function (element, input) {
    // UiPath calls this once per scan pass with the criterion, seen hotel keys, and remaining quota.
    // Return JSON with a status, a diagnostic message, and the new rows in Booking's displayed order.
    // UiPath keeps the candidate table and enforces the extraction deadline.
    const doc = element.ownerDocument;
    const view = doc.defaultView;
    const request = JSON.parse(input);
    const text = (node) => (node?.innerText || "").replace(/\s+/g, " ").trim();
    const accessibleText = (node) => node?.getAttribute("aria-label") || text(node);
    const visible = (node) => node.getClientRects().length > 0 &&
        view.getComputedStyle(node).visibility === "visible";
    const displayed = (selector) => [...doc.querySelectorAll(selector)].filter(visible);
    const reply = (status, message = "", rows = []) => JSON.stringify({ status, message, rows });
    // Map the validated criterion to Booking's sort label and URL order.
    const expectedSort = request.criteria === "Cheapest"
        ? "Price (lowest first)"
        : "Property rating (high to low)";
    const expectedOrder = request.criteria === "Cheapest" ? "price" : "class";
    const heading = text(element);
    const totalMatch = heading.match(/([\d,]+)\s+propert(?:y|ies)\s+found\b/i);
    const total = totalMatch ? Number(totalMatch[1].replace(/,/g, "")) : null;
    if (total === 0 || /\bno properties found\b/i.test(heading)) {
        return reply("end", "Booking reports zero properties.");
    }

    // Confirm the sort before reading cards. After a click, let UiPath poll the page again.
    const sortButtons = displayed("button,[role='button']").filter((button) =>
        /^sort by\s*:/i.test(text(button)) || /^sort by\s*:/i.test(accessibleText(button)));
    const activeOrder = new URL(view.location.href).searchParams.get("order");
    const sortConfirmed = activeOrder === expectedOrder || sortButtons.some((button) =>
        [text(button), accessibleText(button)].some((label) =>
            label.toLowerCase().includes(expectedSort.toLowerCase())));
    if (!sortConfirmed) {
        const sortButton = sortButtons.find((button) =>
            [text(button), accessibleText(button)].some((label) => /^sort by\s*:\s*\S/i.test(label))) || sortButtons[0];
        if (!sortButton) return reply("wait", "Waiting for the Booking sort control.");
        const allOptions = displayed("button,a,[role='option'],[role='menuitem'],[role='menuitemradio'],[role='radio'],label,li");
        const options = allOptions.filter((node) => [text(node), accessibleText(node)].some((label) =>
            label.toLowerCase() === expectedSort.toLowerCase()));
        const option = options.find((node) =>
            node.matches("button,a,[role='option'],[role='menuitemradio'],[role='radio'],label")) || options[0];
        const selected = option && ["aria-selected", "aria-checked", "aria-current"]
            .some((attribute) => option.getAttribute(attribute) === "true");
        if (!selected) {
            if (option) {
                (option.closest("button,a,[role='option'],[role='menuitemradio'],[role='radio'],label") || option).click();
            } else if (sortButton.getAttribute("aria-expanded") !== "true") {
                sortButton.click();
            }
            const displayedOptions = allOptions.map(text).filter((label) =>
                /^(recommended|top picks|price|property rating|review score|distance)\b/i.test(label) && label.length <= 60);
            return reply("wait", "Waiting for " + expectedSort + ". Current sort: " +
                accessibleText(sortButton) + ". URL order: " + (activeOrder || "(absent)") +
                ". Visible options: " + [...new Set(displayedOptions)].slice(0, 12).join(" | "));
        }
    }

    // Wait for visible loading indicators before sampling the cards.
    const loader = displayed("[data-testid='loading-spinner'],[role='progressbar'],[data-testid='skeleton-property-card']")
        .some((node) => {
            const bounds = node.getBoundingClientRect();
            return bounds.bottom > 0 && bounds.top < view.innerHeight;
        });
    if (loader) return reply("wait", "Booking is loading more results.");

    const cards = displayed("[data-testid='property-card']");
    if (cards.length === 0) return reply("wait", "Waiting for the sorted hotel cards.");

    // Read cards in page order. A guest review score is required for a card to count toward the quota.
    const rows = [];
    const hotelPaths = new Set();
    const seen = new Set(request.seen);
    for (const card of cards) {
        const titleLink = card.querySelector("a[data-testid='title-link'],a[href*='/hotel/']");
        const title = text(card.querySelector("[data-testid='title']"));
        const review = card.querySelector("[data-testid='review-score']");
        const reviewText = text(review);
        const reviewLines = (review?.innerText || "").split(/\r?\n/).map((line) => line.trim());
        const scoreLabel = accessibleText(review);
        const score = (scoreLabel + " " + reviewText).match(/\bscored\s+(\d{1,2}(?:[.,]\d+)?)(?![\d.,])/i) ||
            reviewLines.map((line) => line.match(/^(\d{1,2}(?:[.,]\d+)?)$/)).find(Boolean);
        const rawLink = titleLink?.getAttribute("href");
        const url = rawLink ? new URL(rawLink, doc.baseURI) : null;
        const isHotel = url && url.protocol === "https:" && /(^|\.)booking\.com$/i.test(url.hostname) &&
            url.pathname.startsWith("/hotel/");
        // Ignore tracking and language variants in the key while keeping the complete URL for the shortlist.
        const path = isHotel ? url.pathname.replace(/\.[a-z]{2}(?:-[a-z]{2})?\.html$/i, ".html") : "";
        if (path) hotelPaths.add(path);
        if (seen.has(path)) continue;
        if (!score) {
            if (/\bscored\b/i.test(scoreLabel + " " + reviewText)) {
                return reply("error", "A Booking guest score is displayed in an unexpected format.");
            }
            continue;
        }
        const reviewScore = Number(score[1].replace(",", "."));
        if (reviewScore <= 0 || reviewScore > 10) {
            return reply("error", "A Booking guest score is outside the 1–10 scale.");
        }
        if (!path) return reply("error", "A rated hotel has no identifiable Booking hotel link.");

        // Read the review count separately from the score. Keep unavailable shortlist fields as null.
        const reviews = reviewLines.map((line) => line.match(/^(\d+(?:[,\u00a0\u202f ]\d{3})*)\s+reviews?\b/i)).find(Boolean) ||
            reviewText.match(/(?:^|[^\d.,])(\d+(?:,\d{3})*)\s+reviews?\b/i);
        const priceLabel = text(card.querySelector("[data-testid='price-and-discounted-price']"));
        const price = priceLabel.match(/^EGP\s*([\d,]+(?:\.\d{1,2})?)$/i);
        if (!price && /^[A-Z]{3}\s*[\d,.]/i.test(priceLabel) && !/^EGP\b/i.test(priceLabel)) {
            const currency = priceLabel.split(/\s+|\d/)[0];
            return reply("error", "Booking is showing prices in " + currency + "; this workflow requires EGP.");
        }
        seen.add(path);
        rows.push({
            key: path,
            HotelName: title || null,
            PriceEGP: price ? Number(price[1].replace(/,/g, "")) : null,
            ReviewScore: reviewScore,
            ReviewCount: reviews ? Number(reviews[1].replace(/\D/g, "")) : null,
            HotelUrl: url.href
        });
        if (rows.length === request.remaining) {
            return reply("limit", "Collected the requested sample.", rows);
        }
    }

    // Return a partial sample only when Booking confirms the end. Otherwise load or scroll for more cards.
    const loadMore = displayed("button").find((button) =>
        /^(load more results|show more results|load more properties)$/i.test(text(button)));
    const moreInView = loadMore && loadMore.getBoundingClientRect().top < view.innerHeight &&
        loadMore.getBoundingClientRect().bottom > 0;
    const lastCard = cards[cards.length - 1];
    const lastCardReached = lastCard.getBoundingClientRect().bottom <= view.innerHeight;
    const endMessage = displayed("[role='status'],[data-testid='pagination'],p")
        .find((node) => /^(you(['’]ve| have) (viewed|seen) all (results|properties)|no more (results|properties))[.!]?$/i.test(text(node)));
    if (!loadMore && (endMessage || (lastCardReached && total !== null && hotelPaths.size >= total))) {
        return reply("end", "Booking confirms the end of the results.", rows);
    }
    if (moreInView && !loadMore.disabled && loadMore.getAttribute("aria-disabled") !== "true") {
        loadMore.click();
    } else {
        // Step by less than one viewport so lazy-mounted cards are read in order.
        view.scrollBy(0, Math.floor(view.innerHeight * 0.8));
    }
    return reply("scroll", "Waiting for the next hotel cards.", rows);
}
