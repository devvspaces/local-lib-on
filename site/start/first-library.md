# Your first library

Local Lib doesn't copy or move your books. It **indexes them where they are** and keeps watching those folders, so new, moved and deleted files are picked up on their own. Your files are never modified.

## Add your books

On the **Library** screen, use the toolbar buttons:

- **Add & watch folder** (folder icon with a plus): pick a folder such as `~/Books` or `Documents/Papers`. Everything inside it, including subfolders, is added, and the folder keeps being watched.
- **Import files**: pick individual files.
- **Add by ISBN / DOI / arXiv** (the **ID** button): paste an identifier or a doi.org / arxiv.org link to create an entry with full metadata, ready to cite. For arXiv, the PDF is downloaded too.

You can manage watched folders later in **Settings → Library → Library folders**. When you stop watching a folder, you choose whether its books also leave the library (the files on disk are never deleted).

::: tip Supported formats
PDF, EPUB, MOBI/AZW3, FB2, CBZ, DjVu, Word DOCX, OpenDocument ODT, and plain TXT/Markdown.
:::

## What happens next

For each book, Local Lib:
1. reads the metadata embedded in the file, plus any ISBN, DOI and copyright-page details printed inside the book;
2. looks up missing details (authors, edition, publisher, pages, every ISBN) on Crossref, Open Library and Google Books;
3. finds a cover;
4. spots duplicates by file content, even when the file names differ.

Your own edits to a book's details are never overwritten by later lookups.

## Organize

- **Collections** can be nested, like folders. A book can be in several.
- **Tags** have colors and work across collections.
- **Smart collections** are saved searches that update themselves.
- **Author pages** list everything by one author.
- Switch between **Grid** and **List** views in the toolbar. The **Continue reading** shelf shows what you're in the middle of.

<!-- Screenshot needed: desktop library in grid view with the sidebar showing collections and tags. -->
::: info Screenshot coming soon
A picture of the Library screen will go here.
:::

## Open a book

Double-click a book to open it in the reader. Local Lib remembers exactly where you stopped (page and position, or the exact spot in an EPUB), along with your zoom, theme and text settings for that book.

Next: [Reader basics](/reading/basics) · [Set up sync](/sync/)
