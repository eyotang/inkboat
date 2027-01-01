#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#include <stdatomic.h>
#include <unistd.h>
#include <stdlib.h>

typedef struct {
    const void *capture;
    bool (*live)(const void *);
    bool (*push)(const void *, const int16_t *, size_t);
    atomic_bool failed;
} Input;

static void receive(void *context, AudioQueueRef queue, AudioQueueBufferRef buffer,
                    const AudioTimeStamp *time, UInt32 packets,
                    const AudioStreamPacketDescription *descriptions) {
    (void)time;
    (void)packets;
    (void)descriptions;
    Input *input = context;
    if (!input->live(input->capture)) return;
    if (!buffer->mAudioDataByteSize || buffer->mAudioDataByteSize > buffer->mAudioDataBytesCapacity ||
        buffer->mAudioDataByteSize % 2) {
        atomic_store(&input->failed, true);
        return;
    }
    if (input->push(input->capture, buffer->mAudioData, buffer->mAudioDataByteSize / 2) &&
        AudioQueueEnqueueBuffer(queue, buffer, 0, NULL))
        atomic_store(&input->failed, true);
}

int inkboat_authorize(const void *capture, bool (*live)(const void *)) {
    @autoreleasepool {
        if (!live(capture)) return 0;
        // An unconfigured development bundle must never trigger TCC termination.
        if (![NSBundle.mainBundle objectForInfoDictionaryKey:@"NSMicrophoneUsageDescription"])
            return 3;
        if ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] == AVAuthorizationStatusNotDetermined) {
            // The completion owns only this semaphore. It cannot start a cancelled
            // session or retain the capture even if the user answers much later.
            dispatch_semaphore_t answer = dispatch_semaphore_create(0);
            [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) {
                (void)granted;
                dispatch_semaphore_signal(answer);
            }];
            while (dispatch_semaphore_wait(answer, dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_MSEC)))
                if (!live(capture)) return 0;
        }
        if (!live(capture)) return 0;
        if ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] != AVAuthorizationStatusAuthorized)
            return 2;
        return 0;
    }
}

int inkboat_record(const void *capture, bool (*live)(const void *),
                   bool (*push)(const void *, const int16_t *, size_t)) {
    @autoreleasepool {
        if (!live(capture)) return 0;
        AudioStreamBasicDescription format = {
            .mSampleRate = 16000, .mFormatID = kAudioFormatLinearPCM,
            .mFormatFlags = kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
            .mBytesPerPacket = 2, .mFramesPerPacket = 1, .mBytesPerFrame = 2,
            .mChannelsPerFrame = 1, .mBitsPerChannel = 16,
        };
        // Disposal can fail. Keep the callback context alive with the fenced
        // native session until process exit if the queue cannot be reclaimed.
        Input *input = malloc(sizeof(*input));
        if (!input) return 3;
        *input = (Input){capture, live, push, false};
        AudioQueueRef queue = NULL;
        if (AudioQueueNewInput(&format, receive, input, NULL, NULL, 0, &queue)) {
            free(input);
            return 3;
        }
        OSStatus error = noErr;
        for (int i = 0; i < 4 && !error && live(capture); i++) {
            AudioQueueBufferRef buffer;
            error = AudioQueueAllocateBuffer(queue, 640, &buffer);
            if (!error) error = AudioQueueEnqueueBuffer(queue, buffer, 0, NULL);
        }
        if (!error && live(capture)) error = AudioQueueStart(queue, NULL);
        while (!error && live(capture) && !atomic_load(&input->failed)) usleep(10000);
        OSStatus stopped = AudioQueueStop(queue, true);
        if (AudioQueueDispose(queue, true)) return 5;
        bool failed = atomic_load(&input->failed);
        free(input);
        return error ? 3 : stopped ? 6 : failed ? 4 : 0;
    }
}
