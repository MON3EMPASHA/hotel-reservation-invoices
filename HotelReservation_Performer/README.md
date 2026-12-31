### REFrameWork Template ###
**Robotic Enterprise Framework**

* Built on top of *Transactional Business Process* template
* Uses *State Machine* layout for the phases of automation project
* Offers high level logging, exception handling and recovery
* Keeps external settings in the *Data/Config.json* file; the transaction queue is selected on *Get Transaction Item* and recorded as a resource
* Pulls credentials from Orchestrator assets
* Gets transaction data from Orchestrator queue and updates back status
* Takes screenshots in case of system exceptions


### How It Works ###

1. **INITIALIZE PROCESS**
 + ./Framework/*InitAllSettings* - Load configuration data (settings and constants) from the Data/Config.json file
 + ./Framework/*InitiAllApplications* - Open and login to applications used throughout the process

2. **GET TRANSACTION DATA**
 + ./Framework/*GetTransactionData* - Fetches transactions from the Orchestrator queue selected on *Get Transaction Item* or any other configured data source

3. **PROCESS TRANSACTION**
 + *Process* - Process trasaction and invoke other workflows related to the process being automated 
 + ./Framework/*SetTransactionStatus* - Updates the status of the processed transaction (Orchestrator transactions by default): Success, Business Rule Exception or System Exception

4. **END PROCESS**
 + ./Framework/*CloseAllApplications* - Logs out and closes applications used throughout the process


### For New Project ###

1. Check the Data/Config.json file and add/customize any required settings and constants
2. Implement InitAllApplications.xaml and CloseAllApplications.xaml workflows, reading any values they need from the Config dictionary
3. Implement GetTransactionData.xaml and SetTransactionStatus.xaml according to the transaction type being used (Orchestrator queues by default)
4. Implement Process.xaml workflow and invoke other workflows related to the process being automated


### For Coding Agents ###

The guide for coding agents (Claude Code, Codex, Cursor and others) is `Framework/AGENTS.md`, with an
identical `Framework/CLAUDE.md`. It is kept there because Studio replaces the project-root
`AGENTS.md` and `CLAUDE.md` with its own generic files when it creates a project.

### Traveller success email

After the shortlist and Wise invoice are ready, `Framework/Process.xaml` calls
`Workflows/SendSuccessEmail.xaml`. Before the first send, both files must exist
and have content.
REFramework marks success only after SMTP accepts the message and archiving
finishes.

Production uses `SmtpHost`, `SmtpPort`, and the `EmailCredentialAsset` credential
in `OrchestratorQueueFolder` from `Data/Config.json`. Defaults are Gmail with
STARTTLS on port 587 and the `Shared/RobotEmail` credential. Only the literal
loopback host `127.0.0.1` uses a synthetic sender without credentials or TLS.
Queue processing stays disabled in the checked-in configuration.

#### Run the standalone workflow

1. Start a local SMTP capture server listening on `127.0.0.1:1025` with relay disabled.
2. Run `Tests/TestSendSuccessEmail.xaml` in Studio, or use the command below from the Performer folder.
3. Look for one message to `traveller@example.test` greeting Sample Traveller, with
   `RecommendedHotels.xlsx` and `Invoice.pdf` from `Tests/Fixtures`. The workflow
   writes a receipt and an email copy under a new `%TEMP%\HotelEmail-*` folder.

```powershell
uip rpa run --project-dir . --file-path Tests/TestSendSuccessEmail.xaml --output json
```

For a retry test, pass the same absolute directory as `in_TestFolder` on each run.
Move the archived `.eml` aside, change or remove an attachment in a working copy
of the fixtures, and rerun. The archive should reappear with the original
attachment and no new SMTP message. For a missing-file test, use a fresh
`in_TestFolder` and remove or empty either file from the working copy.

#### Retry handling

Use a durable `OutputFolder` shared by all robots handling retries. The Performer
writes to `Queue-<folder>+<queue>-<queue definition ID>/Request No <ID>/` under
that root. Each queue gets its own workbook, invoice, and delivery state. For
submission, use the request artifacts from the final queue.

- A `.sent` receipt records SMTP acceptance. Keep it when retrying an archive
  failure. The Performer copies the saved `.draft` message to `.eml`, so the
  archive can be restored even if the original files have since changed.
- A `.pending` file without a receipt means the delivery outcome needs review.
  Check the sender's Sent Items or SMTP logs. If delivered, rename the file
  to `.sent`. If confirmed undelivered, remove the pending file before retrying.
  Leave it in place while the result is uncertain.
- When migrating an existing queue with receipts in flat `Request No <ID>`
  folders, set `LegacyOutputQueueDefinitionId` in Config to that queue's numeric
  ID. Only that queue can reuse those receipts. If both the archived email and
  its snapshot are missing, recover the original email before retrying the archive.

### Traveller business-failure email

REFramework attempts the queue status update first. Then
`SendBusinessFailureEmail.xaml` sends the original reason without attachments. It uses
the same SMTP configuration as the success email and saves
`BusinessFailureEmail.eml` in the request folder. A missing address or mail failure
is logged separately so the original booking reason stays on the queue item.
