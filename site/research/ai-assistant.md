# AI assistant

The assistant is optional, and you **bring your own model**. Local Lib has no AI service of its own and no subscription.

## Set it up

Open **Settings → AI** and choose a provider:

| Provider | What you need |
| --- | --- |
| **Anthropic (Claude)** | An API key from [console.anthropic.com](https://console.anthropic.com). |
| **Google Gemini (AI Studio key)** | A free key from [aistudio.google.com](https://aistudio.google.com/apikey). |
| **OpenAI-compatible** | An OpenAI key, or a **local model** with Ollama or LM Studio, which needs no key and keeps everything on your computer. |

Keys are stored in your system keychain.

## What it can do

- **Ask about a book**: open the assistant in the reader's **Split view** and ask questions. Answers cite the passages they used, and clicking a citation opens that page.
- **Ask across your library**: in research mode the assistant searches your library, reads pages and checks your highlights itself, then answers with links like [book:page]. Notes and flashcards it suggests are only saved when you confirm.
- **Explain, Summarize or Translate** selected text from the selection menu.
- **Summarize chapter** {#summaries}: in the reader's Contents panel. Summaries are saved in your [notebook](/study/notebook).
- **Book overview**: combines the chapter summaries into a thesis, key ideas, a chapter-by-chapter outline and questions to think about.
- **Flashcard suggestions**: **Make flashcards for this page**.
- **Study plans**: optional focus questions for each day. See [Goals & study plans](/study/study-plans).
- **Search by meaning**: see [Search](/study/search#search-by-meaning).
- **Voice questions** while listening: see [Read aloud](/reading/read-aloud#ask-questions-while-you-listen).

## What's sent to the provider

Only what's needed for each request: the passages retrieved from your books, your selection and your question. Your library, files and notes are not uploaded. With a local model, nothing leaves your computer.

The AI assistant is desktop-only.
