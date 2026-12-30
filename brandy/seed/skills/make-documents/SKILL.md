---
name: make-documents
description: "A PDF, a Word or Excel file, a plan, proposal, one-pager, guide, case study or any text to share or print."
---

# Documents people read

1. Who reads it, and what should they decide or do after it? Write for that.
2. Write the full text once, in the `content` of `marketing__make_document`. Never write it in the chat first.
3. Build it in this order:
   - `# Title` and one line under it that gives the answer
   - The main point or the decision, in three sentences or fewer
   - Sections with `##` headings that say something ("Fix the pricing page first", not "Recommendations")
   - A table for anything with two or more columns, at most five columns with short cells
   - `- [ ]` tasks with an owner and a date for next steps
   - A ```chart block with "Name: 40" lines when numbers are compared. Only real numbers.
   - A title above each chart that says what it shows ("Brand clicks cost a third"), never "Chart" or the name of the column.
   - A one-pager to hand out: a picture under each `##` heading as `![](file.svg)` stands beside that section, and the first one stands large beside the title. Use drawings that exist: when posts on the same subject are made in the same job, give their files here as well, and draw nothing twice. Up to four short facts go in a table with an empty first row, `| | |`. Otherwise draw them (see make-posts). Last, a short section that says what to do, with the web address: it gets the brand's color. It needs `pages: 1`.
4. Length: proposal or one-pager 1 page, plan or audit 2 to 4 pages, guide as long as it is useful.
5. Format: PDF to read or send, `word` when the user will edit it, `both` when you do not know who gets it. `excel` for lists, calendars and budgets that the user will sort, filter or add up: each table becomes a sheet named after its heading, with any number of columns and the whole text in its cells. Never write a program to make a file.
6. In the chat, two to four sentences: what matters most, and the one thing you need from the user.

To change a document, make it again with the same title and only `changes`: the old words and the new ones. It replaces the old one. Write the full text again only when most of it changes.
