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
`Workflows/SendSuccessEmail.xaml`. Both files must exist and have content.
REFramework marks success only after delivery and archiving finish.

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
Move the archived `.eml` aside and rerun. The copy should reappear with no new
SMTP message. For negative tests, point `in_FixtureFolder` at a copy of the
fixtures and remove or empty either file. The exception should name that file.

#### Retry handling

Keep the request folder on durable storage shared by all robots handling retries.
A receipt is specific to the queue folder, queue name and request ID. Protect this
folder like the attachments. It holds the original documents and email.

- A `.sent` receipt records SMTP acceptance. Keep it when retrying an archive
  failure. The Performer skips Booking, Wise and SMTP and reuses the original files.
- A `.pending` file without a receipt means the delivery outcome needs review.
  Check the sender's Sent Items or SMTP logs. If delivered, rename the file
  to `.sent`. If confirmed undelivered, remove the pending file before retrying.
  Leave it in place while the result is uncertain.
