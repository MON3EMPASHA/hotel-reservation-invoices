# Hotel Reservation Invoices — Team Task List

See the [implementation blueprint](./Implementation%20Blueprint.md) for the workflow contracts and test checklist.

Two members build the Dispatcher, three build the Performer, and one builds the Reporter. Each member can start with their own test data. The three Performer members integrate their workflows together.

| Member | Build | Test independently |
|---|---|---|
| **Ahmed — Dispatcher validation** | Validate every Excel row and return all errors together. Name each missing field. Check email syntax, age 18–65, and date order. | Use a copy of the starter workbook. Request 1 should return both age and date errors. A valid row should return no errors. |
| **Mohamed Attia — Dispatcher framework** | Read Excel, call validation, send one correction email per invalid row, and add valid rows to the queue using Request ID as the unique reference. Log added, invalid and duplicate totals. | Use a temporary validator, your own queue and a test inbox. Run the same input twice and verify that the second run adds no items. |
| **Abdelmonem — Performer search and extraction** | Enter destination, dates, adults and rooms. Check that the destination is still correct after Search. Apply the requested sort and scroll until you have 20 unique rated hotels or reach the end. Return the candidate table. | Use a standalone valid Hurghada request. Test both sorts, destination verification, the 20-rated-hotel cutoff and exclusion of duplicate and unrated cards. |
| **Mohamed Hussein — Performer ranking and shortlist** | Drop candidates missing name, guest score, review count or full-stay price. Rank the top three, open their hotel pages for addresses, and write `RecommendedHotels.xlsx`. | Use a sample candidate table with a missing price, tied scores and hotel URLs. Test cheapest-first ranking and the Quality tie-break by review count. |
| **Emily — Performer invoice and traveller emails** | Use the first-ranked hotel to create and download `Invoice.pdf` from Wise. Send one success email with both files or a business-failure email with its reason. | Use a sample traveller, hotel, shortlist workbook and test inbox. Inspect the invoice fields and verify both email paths. |
| **Salma — Reporter** | Read the day's finished queue items, exclude open items and retried copies, write `DailyReport.xlsx`, and send one report email with the status counts. | Use a personal queue with successful, failed, open and retried items. Check that each finished request appears once and the email counts match the workbook. |

## Integration

1. **Dispatcher.** Ahmed and Mohamed Attia connect validation to the Dispatcher framework. Agree on the Excel fields, validation error list and queue keys before building.
2. **Performer.** Abdelmonem, Mohamed Hussein and Emily connect all three workflows in one Performer REFramework project. The search returns a candidate table. The shortlist returns the workbook path and first-ranked hotel. The invoice and email workflows use those outputs. The three members jointly wire and test queue intake, the rooms-versus-travellers check before search, final statuses and the single automatic retry.
3. **Reporter.** Salma points the Reporter at the same queue and verifies the daily workbook and report email against the final queue items.
4. **Final run.** Run Dispatcher → Performer → Reporter on one clean shared queue. Expect three correction emails, seven queued requests, four Successful, three Failed, and one report email with matching counts. Verify both attachments for every successful request. Test duplicate dispatch and the retry separately.

