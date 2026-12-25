# Hotel Reservation Invoices — implementation blueprint

The travel desk starts with ten requests in Excel. The **Dispatcher** validates the rows and queues valid requests. The **Performer** researches three hotels, creates a Wise invoice for the first-ranked hotel, and emails the traveller. The **Reporter** reads the queue after processing and emails the travel desk a daily summary. For successful requests, the process ends when the traveller receives the invoice and recommendations.

```mermaid
flowchart LR
    Excel["TravellersRequests.xlsx"] --> D["Dispatcher<br/>Validate each Excel row"]
    D -->|"Invalid row"| E["One correction email<br/>with all validation problems"]
    D -->|"Valid row"| Q[("Orchestrator queue<br/>Reference = Request ID")]
    Q --> P["Performer<br/>Process one queued request"]
    P -->|"Success"| Files["Three hotels in Excel<br/>Invoice PDF for hotel #1<br/>One email with both files"]
    P -->|"Business exception"| B["Failed item<br/>One reason email"]
    P -->|"System exception"| S["Orchestrator retries once"]
    P -->|"Final transaction results"| Q
    Q -->|"Today's final items"| R["Reporter<br/>DailyReport.xlsx and one summary email"]
```

## Instructor clarification

Booking.com loads additional results as the robot scrolls. The team should apply the requested sort, collect the first 20 hotels with a guest review score, and then validate and rank that sample. The instructor also added a destination verification step, demonstrated two queue setups, and suggested giving everyone a Performer workflow, with two members also contributing to the Dispatcher and two to the Reporter.

## 1. What each robot implements

### Dispatcher

1. Read `Input/TravellersRequests.xlsx`, `Sheet1`. Use one row per REFramework transaction as the recommended design. Check all 11 fields for blank values, check email syntax, parse both dates, require check-out after check-in, and validate age 18–65 inclusive.
2. Collect every applicable error before excluding the row. For each blank cell, name the field in the correction email, for example `Missing data in "Check-out"`. Include blank check-in, check-out, destination, traveller count, room count and criteria, as well as the other required fields from the brief. For an invalid row, email `Request <ID>: please fix` with the complete list. Each member can use an inbox they can access for testing. Fill every Email cell in a working copy. For genuinely invalid or missing recipient addresses, record that delivery is impossible and route only to a designated internal mailbox if that fallback is agreed. Keep invalid rows out of the queue in either case.
3. Add one queue item per valid row, using the Request ID as the unique reference. Treat a confirmed duplicate-reference error as a warning and continue. Let unrelated queue errors surface as system errors.
4. At the end of the run, log added, invalid and duplicate totals. Leave room-count comparisons, destination availability and site acceptance of the stay to the Performer.

### Performer

1. Get a queue item and include its Request ID in every item-related log. If rooms exceed travellers, fail with a business exception and send the reason email before taking any booking action. Open and close the Booking.com and Wise applications through REFramework's application lifecycle. Have the search and invoice workflows attach to the browser session opened by the framework.
2. On Booking.com in English and EGP, enter the destination, both dates, number of adults and number of rooms. Select the intended destination from the suggestions. Use **Check App State** and read the selected value after entry. After pressing Search, wait for the result state and verify that the destination field or results heading still matches the request. Accept formatting or a country suffix only if it still identifies the same destination. If Hurghada becomes Moḥsen Kheyl, reselect Hurghada and check again before using any results. Report a clear site rejection of the requested destination or dates as a business exception. Treat a persistent unexplained destination switch, a missing expected UI element or a transient connection failure as a system exception.
3. Apply the site sort before extraction. Scroll through the results in displayed order, ignoring banners and duplicate cards, until reaching **20 unique hotels with a guest review score** or the confirmed end of the results. Unrated cards do not count toward 20. Within that sample, exclude any hotel missing its name, guest review score, review count or full-stay EGP price. Rank the remaining hotels numerically using the rules below and take exactly three. Open each shortlisted hotel's own page and extract the location address shown near the hotel name. Save `RecommendedHotels.xlsx` with three rows in rank order and five columns `Hotel Name`, `Price (EGP)`, `Review Score`, `Number of Reviews`, `Address`.
4. Create an invoice on Wise for the first-ranked hotel using the mapping below. Wait for that transaction's download to finish and save it as `Invoice.pdf`. Save both files in `Output/Request No <ID>/`.
5. Send one success email to the traveller with both completed files attached. Mark the item successful only after the email step succeeds. Send one reason email for a confirmed business exception and record its reason on the queue item. For a system exception, use the queue's one automatic retry, with no extra transaction-level retry loop.
6. On retry, keep generated files tied to the Request ID. Use staged writes and a consistent output folder so incomplete files cannot be emailed. Keep the mail send as the last business action and record confirmed sends to avoid resending on a recoverable failure. When the mail provider's result is uncertain, check delivery or Sent Items before a resend.

| Criteria | Booking.com sort from the instructor demo | Robot ranking within the validated sample |
|---|---|---|
| `Cheapest` | `Price (lowest first)` | Full-stay EGP price ascending |
| `Quality` | `Property rating (high to low)` | Guest review score descending, then review count descending |

Use the numeric guest review score shown beside the review count, such as 9.9, for the final Quality ranking. Keep displayed order for any remaining ties. The working interpretation is to stop collecting at 20 rated hotels and then apply the four-field check. A rated hotel missing a price or another required field is dropped from that sample without pulling in a 21st rated hotel. If fewer than three eligible hotels remain after a successful scan, the blueprint proposes a business exception. Treat an extraction failure or a stalled scroll without a confirmed end as a system exception.

**Demo versus test data.** Ahmed Mohamed demonstrates Hurghada, 5 adults, 3 rooms and Cheapest in the browser. Starter request **1** has an age of **70** and check-out before check-in, so the real Dispatcher sends one correction email covering both and never queues it. To practise the Performer with those search inputs, use a separate fixture with valid dates and age.

| Wise field | Value |
|---|---|
| Invoice number | Request ID |
| Your company details | Delta Trading Travel Desk |
| Bill to | Traveller's full name and email |
| Currency | Egyptian pound (EGP) |
| Invoice date / due date | Check-in / check-out |
| Item description | `Your request no. <ID> is processed for <hotel name>, <address>` |
| Unit cost / quantity | First hotel's full-stay price / 1 |

### Reporter

1. Use **Get Queue Items** with **Filter Builder**, scoped to the shared queue and the reporting date. Use Cairo time consistently. The recommended interpretation of today's finished items is a final processing timestamp within the Cairo calendar day. Apply the exact date and status checks in the workflow as needed and ensure the query includes every page of results for the day.
2. Exclude `New`, `In Progress` and `Retried`. Keep the final item per Request ID and preserve its status and reason. Use the whole day's queue activity, even when the Performer ran several times.
3. Write `DailyReport.xlsx` with Request ID, Status and Reason. Suggested location `Output/Report/`. Send a single email to `ReporterMail` with the Cairo date and counts by status. Attaching the workbook is optional. Requests 1–3 were never queued, so they do not appear in this workbook.

## 2. Interfaces to agree before development

Use three UiPath REFramework projects with their own Config. Set the queue to use unique references and **one automatic retry**. See the queue setup below for solo development and the final run. Keep configurable paths, URLs and operational mail settings in Config. Traveller email is input data. Use an Orchestrator credential asset or secure mail connection for credentials. Annotate every workflow, prefix arguments with `in_` and `out_`, and record error causes and Request IDs in the appropriate logs.

| Excel header | Queue contract |
|---|---|
| `Request ID` | Queue `Reference`, normalized as text, e.g. `7` |
| `First Name`, `Last Name`, `Email`, `Destination` | `FirstName`, `LastName`, `Email`, `Destination` as text |
| `Age`, `No. of travellers`, `No. of Rooms` | `Age`, `Travellers`, `Rooms` as whole numbers |
| `Check-in`, `Check-out` | `CheckIn`, `CheckOut` as ISO date strings `yyyy-MM-dd` |
| `Criteria` | `Criteria` as `Cheapest` or `Quality` |

Suggested Config keys include `QueueName`, `QueueFolderPath` where needed, `InputWorkbookPath`, `OutputRoot`, `BookingUrl`, `WiseInvoiceUrl`, `DownloadFolder`, `ReporterMail` and mail connection settings. Use UiPath's REFramework lifecycle to load settings, get work, process it, set the result and close applications. Keep retries attributable to the queue's setting.

| Workflow | Inputs | Outputs |
|---|---|---|
| `ValidateRequest.xaml` | `in_RequestRow` with the starter's Excel headers | `out_Errors` as a list of field-specific messages. An empty list means the row is valid. |
| `ReadDailyQueueResults.xaml` | `in_QueueName`, folder, Cairo reporting date | `out_ReportRows` DataTable with `RequestId`, `Status` and `Reason` as strings. |
| `SubmitBookingSearch.xaml` | `in_RequestId`, destination, dates, adults, rooms, Booking browser target | Verified results state in the same browser target, or an exception. |
| `ExtractCandidates.xaml` | `in_RequestId`, criteria, Booking browser target already on a verified results page | `out_Candidates` DataTable of up to 20 unique rated hotels in displayed order. Columns are `HotelName` (String), `PriceEGP` (Decimal), `ReviewScore` (Decimal), `ReviewCount` (Int32) and `HotelUrl` (String). Missing price or review count can be `DBNull` so the next workflow can exclude that card. |
| `BuildShortlist.xaml` | `in_RequestId`, `in_Candidates`, criteria, Booking browser target, request output directory | `out_Shortlist` as the ranked three-row DataTable with an added `Address` (String) column, and `out_RecommendationsPath` for the Excel file. |
| `CreateInvoice.xaml` | `in_RequestId`, traveller name/email, dates, first hotel's name/address/price, Wise browser target, download and output directories | `out_InvoicePath` for the finished PDF. |

Pick one UiPath activity package/version and browser-target argument type before splitting the Performer workflows. Each feature can have its own local runner that opens its browser tab, supplies inputs and invokes the workflow. During integration, the Performer's framework supplies that same browser context. Treat explicit site rejection as a `BusinessRuleException` and let unexpected technical failures propagate to the framework.

## 3. Queue setup and six equal work packages

### Orchestrator options from the instructor

| Option | Use it for |
|---|---|
| **Matching queues and folders in each member's environment** | Independent tests. Use the same names, queue settings and payload contract. Each queue contains its own transactions. |
| **One shared Orchestrator folder and queue** | Team integration. The instructor showed **Admin → Accounts and Local Groups → User Accounts** for inviting members. The person with admin access can invite the team, then grant the needed access to the same folder. Point all three robots at that folder and queue for the final run. |

Use individual queues or local fixtures while building. If shared access is unavailable at integration time, run all three merged projects in one member's environment against a single clean queue while the whole team reviews the run.

### Named team assignments

Two members build the Dispatcher, three build the Performer, and one builds the Reporter. Agree on the queue contract and workflow arguments before starting. Use separate queues, local runners and temporary workflow outputs for independent testing.

| Member | Build | Test independently |
|---|---|---|
| **Ahmed — Dispatcher validation** | Validate every Excel row and return all errors together. Name each missing field. Check email syntax, age 18–65, and date order. | Use a copy of the starter workbook. Request 1 should return both age and date errors. A valid row should return no errors. |
| **Mohamed Attia — Dispatcher framework** | Read Excel, call validation, send one correction email per invalid row, and add valid rows to the queue using Request ID as the unique reference. Log added, invalid and duplicate totals. | Use a temporary validator, your own queue and a test inbox. Run the same input twice and verify that the second run adds no items. |
| **Abdelmonem — Performer search and extraction** | Enter destination, dates, adults and rooms. Check that the destination is still correct after Search. Apply the requested sort and scroll until you have 20 unique rated hotels or reach the end. Return the candidate table. | Use a standalone valid Hurghada request. Test both sorts, destination verification, the 20-rated-hotel cutoff and exclusion of duplicate and unrated cards. |
| **Mohamed Hussein — Performer ranking and shortlist** | Drop candidates missing name, guest score, review count or full-stay price. Rank the top three, open their hotel pages for addresses, and write `RecommendedHotels.xlsx`. | Use a sample candidate table with a missing price, tied scores and hotel URLs. Test cheapest-first ranking and the Quality tie-break by review count. |
| **Emily — Performer invoice and traveller emails** | Use the first-ranked hotel to create and download `Invoice.pdf` from Wise. Send one success email with both files or a business-failure email with its reason. | Use a sample traveller, hotel, shortlist workbook and test inbox. Inspect the invoice fields and verify both email paths. |
| **Salma — Reporter** | Read the day's finished queue items, exclude open items and retried copies, write `DailyReport.xlsx`, and send one report email with the status counts. | Use a personal queue with successful, failed, open and retried items. Check that each finished request appears once and the email counts match the workbook. |

Ahmed and Mohamed Attia connect the validation workflow to the Dispatcher. Abdelmonem, Mohamed Hussein and Emily integrate their three workflows in one Performer REFramework project. Search passes the candidate table to the shortlist workflow. Shortlist passes its workbook path and selected hotel to the invoice and email workflows. The three Performer members jointly wire queue intake, the room-count check before search, transaction status and the automatic retry. Salma runs the Reporter against the same queue.

The [team task list](./Team%20Task%20List.md) is the shareable version of these assignments.

## 4. Final check together

Fill all ten Email cells with an approved team-controlled inbox in a **working copy**. The four success cases in the starter have check-ins **December 28–31, 2026**, and the deadline is **December 31 at 11:59 PM Cairo time**. Run the original success cases before their applicable dates. If Booking.com has already rejected a past check-in, agree with the coach on a dated test copy before changing dates for evidence. Preserve the intentional failures and document any changes. Destination spelling and room availability also need a live check for requests 7–10.

| Check | Expected from the brief |
|---|---|
| First Dispatcher run | 3 correction emails and 7 New items. **1** date order and age 70. **2** missing check-out. **3** missing first name. |
| Second Dispatcher run | 0 added and 7 duplicate warnings. Use the duplicate test run for reliability evidence. |
| Performer business failures | **4** destination not found. **5** and **6** too many rooms, caught before search. Each item ends Failed with a business reason and a reason email. |
| Booking destination and sampling | If the destination changes after Search, stop extraction and recheck the intended destination. An unrated card does not count toward 20. An incomplete rated card is excluded before ranking. Verify both site sorts and a Quality tie based on review count. |
| Performer successes | **7–10** Successful. Each has three complete shortlist rows, a PDF for rank 1 and one email with both attachments. Check counts and artifact consistency since live hotel names and prices vary. |
| Retry drill | Interrupt network access during a Booking operation for one test item. Observe one automatic retry. The final attempt either succeeds after recovery or ends Failed with a system reason. Use a separate test queue for this drill. |
| Reporter | With a clean run and all seven finished on the reporting day, seven workbook rows and one email to `ReporterMail` showing **4 Successful · 3 Failed**. Retried copies and open items are excluded. |

For the final clean run, use a new queue, run Dispatcher → Performer → Reporter, and check the queue, workbook, messages and output folders together. Team members can each verify the evidence from their own work package in the same session.

## 5. Submission checklist

- `Sprint03_Project_<TeamName>.zip` containing the three runnable UiPath projects.
- `Output/Request No 1/` through `Output/Request No 10/`. Create missing folders by hand. Save every received request email with its attachments or as a PDF. Include standalone `RecommendedHotels.xlsx` and `Invoice.pdf` in each successful request folder.
- `Output/Report/` containing the report email and, using this blueprint's suggested location, `DailyReport.xlsx`.
- `Dispatcher.txt`, `Performer.txt` and `Reporter.txt`, exported from UiPath Studio's Output panel after the final run.
- One screenshot of the final clean Orchestrator queue's Transactions page. All team members upload the same ZIP on the LMS by the brief's deadline.

The rubric gives the Performer the largest individual scope weight (30%). For quality it gives 40% to the end-to-end run, 30% to workflow/config/logging hygiene and 30% to reliable duplicate and retry handling.

## Sources

- [Project brief](./Project-brief-%28PDF%29.pdf), pages 1–6
- [Starter workbook](./Sprint03_Starter/Input/TravellersRequests.xlsx), Sheet1
- Instructor discussion as relayed by the team member, with four Booking.com screenshots showing results, the hotel address and the destination field
