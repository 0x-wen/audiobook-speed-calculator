# Audiobook Speed Calculator (`audiobookcalc.com`)

A fast, privacy-first web utility for audiobook, podcast, and lecture listeners to calculate exact playback durations, time saved, completion dates, and library loan deadlines without base-60 decimal math errors.

**Live Tool:** [https://audiobookcalc.com/](https://audiobookcalc.com/)

## Included Calculators

- **[Audiobook Speed Calculator](https://audiobookcalc.com/)**: Convert `HH:MM:SS` durations across `0.5x–3.0x` playback speeds, compare speed tiers, estimate finish dates, and save active books locally (`localStorage`).
- **[Libby Loan Speed Calculator](https://audiobookcalc.com/libby-loan-speed-calculator.html)**: Reverse-calculate the minimum playback speed needed to finish a library loan before it expires.
- **[Audible Speed Planner](https://audiobookcalc.com/audible-speed-calculator.html)**: Estimate completion dates for long titles based on daily commute listening minutes.
- **[Playback Speed Calculator](https://audiobookcalc.com/playback-speed-calculator.html)**: Stack multiple video lectures or podcast episodes into a combined queue runtime.
- **[Audiobook Percentage Calculator](https://audiobookcalc.com/audiobook-percentage-calculator.html)**: Convert elapsed listening time into exact completion percentages for Goodreads or StoryGraph.
- **[1.5x Speed Chart](https://audiobookcalc.com/1-5x-speed-calculator.html)**: Quick-reference conversion table for `1.25x`, `1.5x`, `1.75x`, and `2.0x`.

## Tech Stack

- Pure static HTML5, CSS3, and vanilla JavaScript (zero runtime dependencies, client-side only).
- Deployed on Cloudflare Pages with `sitemap.xml`, `robots.txt`, and Schema.org (`WebApplication` + `FAQPage`) metadata.
