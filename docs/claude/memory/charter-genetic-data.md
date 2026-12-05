---
name: charter-genetic-data
description: Never process real genetic/health data during development; ask before opening risky sources
metadata:
  type: feedback
---

Genetic and health data are special-category data (GDPR art. 9; Tunisia: organic law 2004-63, INPDP). Before opening a source likely to contain such data (lab results, medical or personal documents), state the risk and ask the user's approval.
Some personal PDF files may sit in the working folders: never open or commit them without explicit approval.

**Why:** legal requirement for the future YDNA platform, and an AI-usage charter applied when the project was started from a professional account.
**How to apply:** for YDNA development use only synthetic kits/results; never ingest real users' DNA files. Related: [[ydna-v2-plan]].
