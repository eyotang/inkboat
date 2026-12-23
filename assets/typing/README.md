# 打字采样

两段 WAV 仅用作打字提示音。来自参考版 2.1.3（819f83e）的 `public/audio/typing`，原作者均采用 [Pixabay Content License](https://pixabay.com/service/license-summary/)，[全文](https://pixabay.com/service/terms/)。音频按原许可使用，不作为独立音效库分发。

| 应用内文件 | 作者与来源 | 原文件 | 选段 | 增益 |
| --- | --- | --- | --- | --- |
| gunshot.wav | Microsammy 的 [AK-47 Firing](https://pixabay.com/sound-effects/film-special-effects-ak-47-firing-8760/) | microsammy-ak-47-firing-8760.mp3 | 0–85 毫秒 | 0.20 |
| dog.wav | DRAGON-STUDIO 的 [Dog Bark](https://pixabay.com/sound-effects/nature-dog-bark-382732/) | dragon-studio-dog-bark-382732.mp3 | 45–545 毫秒 | 0.28 |

按参考版 `typing-sounds.ts` 与 `typing-sound-player.ts` 的参数预处理。用 macOS afconvert 将源文件解码为每秒 44,100 帧、16 位小端 PCM，保留原声道，按最近一帧裁剪。增益已写入音频，末 12 毫秒以指数曲线降至 0.001。运行时不需要下载或裁剪音频。
