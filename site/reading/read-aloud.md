# Read aloud & audiobooks

## Listen to any book

Click **Read aloud** in the reader toolbar (⌥Space) to start from the current page, or select text and choose **Read aloud from here**. The sentence being read is highlighted, and the next one is prepared while the current one plays, so there are no gaps.

Use **Voice & speed** to choose a voice and speed. **Next sentence** skips ahead, and **Stop reading** stops.

### Voices

In **Settings → Reading & voices → Read aloud**:
- **Natural offline voices** (Kokoro and Piper). Click **Get** next to one to download it. They run entirely on your computer; nothing is sent anywhere.
- **System voices** on macOS, including the Premium and Enhanced voices you can download in System Settings → Accessibility → Spoken Content.

## Ask questions while you listen

Hold **⌥⇧Space** (or tap the 🎙 button) and ask a question out loud. Reading pauses, the answer is spoken in the same voice, and then reading carries on.

Speech recognition is offline (Moonshine or Whisper, downloaded the first time). Answers use the [AI assistant](/research/ai-assistant), so you need an AI provider set up.

## Audiobooks {#audiobooks}

Turn a book, or some of its chapters, into an **M4B audiobook** read by the natural voices:

1. In the reader, open the export menu (the download icon) and choose **Audiobook (M4B)…**.
2. Pick the chapters and the voice.
3. Rendering runs in the background. Follow its progress, or cancel it, on the **Downloads** screen.

The audiobook has chapter markers, title, author and cover, so it plays well in Apple Books, QuickTime and podcast apps.

::: info Windows and Linux
Audiobook export needs **ffmpeg**. On Windows run `winget install ffmpeg`; on Linux install it from your package manager. macOS needs nothing extra.
:::

Read-aloud and audiobooks are desktop-only.
