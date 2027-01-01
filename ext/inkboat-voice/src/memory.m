#import <AVFoundation/AVFoundation.h>
#include <stdint.h>
#include <stdbool.h>

// Delegate lifetime is independent of Rust. A decode error or interruption
// must not be reported as a natural end.
@interface InkboatClipObserver : NSObject <AVAudioPlayerDelegate>
@property(atomic) int result;
@end
@implementation InkboatClipObserver
- (void)audioPlayerDidFinishPlaying:(AVAudioPlayer *)player successfully:(BOOL)ok {
    self.result = ok ? -1 : -3;
}
- (void)audioPlayerDecodeErrorDidOccur:(AVAudioPlayer *)player error:(NSError *)error {
    self.result = -3;
}
@end

int inkboat_memory_play(const uint8_t *bytes, size_t size, uint32_t speed, uint32_t gain,
                        const void *ctx, bool (*advance)(const void *, uint32_t)) {
    @autoreleasepool {
        @try {
            NSData *data = [NSData dataWithBytes:bytes length:size];
            AVAudioPlayer *player = [[AVAudioPlayer alloc] initWithData:data error:NULL];
            if (!player) return -3;
            InkboatClipObserver *observer = [InkboatClipObserver new];
            player.delegate = observer;
            player.enableRate = YES;
            player.rate = speed / 1000.0f;
            player.volume = gain / 1000.0f;
            if (!advance(ctx, 0)) return -2;
            if (![player play]) return -3;
            int result = -2;
            NSDate *idleSince = nil;
            while (advance(ctx, (uint32_t)(player.currentTime * 1000))) {
                @autoreleasepool {
                    NSDate *until = [NSDate dateWithTimeIntervalSinceNow:0.015];
                    [[NSRunLoop currentRunLoop] runUntilDate:until];
                    [NSThread sleepUntilDate:until];
                }
                if (observer.result) {
                    result = observer.result;
                    break;
                }
                // A short clip can finish before the delegate is delivered.
                if (player.playing) idleSince = nil;
                else if (!idleSince) idleSince = [NSDate date];
                else if (idleSince.timeIntervalSinceNow < -0.25) {
                    result = player.duration > 0 && player.currentTime >= player.duration ? -1 : -3;
                    break;
                }
            }
            player.delegate = nil;
            [player stop];
            return result;
        } @catch (NSException *exception) {
            return -5;
        }
    }
}
