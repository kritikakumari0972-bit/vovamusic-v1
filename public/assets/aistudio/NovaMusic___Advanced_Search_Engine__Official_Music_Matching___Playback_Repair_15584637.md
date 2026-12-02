# PROJECT: NOVAMUSIC — COMPLETE SEARCH ENGINE AND PLAYBACK REPAIR

Act as a senior music-streaming platform engineer, search-engine developer, audio/video playback specialist, API integration engineer, database architect, and QA engineer.

I have already developed NovaMusic. It is an existing music application with a user interface and several music-source integrations. The current project may include Audius, Saavn, OpenMusic, PWA components, YouTube, and other existing providers.

**Your task is to deeply inspect, debug, repair, and upgrade my existing application. Do not create a new application from scratch.**

The goal is to make NovaMusic a dependable, professional music discovery and playback application with excellent search relevance, authentic song matching, reliable full-track playback where available, official music-video matching, and a significantly cleaner search catalog.

Do not merely describe how to fix the problems. Inspect the real source code, identify the root causes, implement the fixes, run tests, resolve the failures you discover, and provide a final report of what actually works.

## 1. THE PROBLEMS YOU MUST SOLVE

My current application has these serious issues:

1. Many songs appear in search results but refuse to play.
2. Some songs do not appear at all, even when they exist on supported music platforms.
3. Some songs play for approximately 30 seconds to one minute and then stop, fail, or change to another recording.
4. Some tracks begin with acceptable audio but later change to an inferior-quality source.
5. DJ remixes, covers, unofficial uploads, slowed versions, and other unwanted recordings sometimes appear instead of the original song.
6. Search results contain duplicate tracks, incorrectly named recordings, misleading results, low-quality uploads, and irrelevant content.
7. A song's displayed title, artist, cover image, audio stream, and music video sometimes do not correspond to one another.
8. Search is insufficiently intelligent when users search for a genre, mood, language, playlist idea, devotional category, or popular collection.
9. YouTube playback introduces unwanted captions or text overlays in some situations.
10. The player and its error handling are unreliable, particularly when switching tracks, changing providers, or recovering from network errors.

Investigate every problem individually. Find its actual cause in the existing code rather than applying superficial workarounds.

## 2. NON-NEGOTIABLE DEVELOPMENT RULES

Before changing anything:

- Inspect the entire repository and understand its current framework, project structure, routing, state management, player implementation, API integrations, environment configuration, and deployment method.
- Locate every file responsible for search, provider requests, track normalization, recommendations, audio playback, video playback, queue management, and error handling.
- Identify existing functions that are duplicated, broken, unused, or conflicting with one another.
- Inspect the current API contracts and how each music source returns track metadata, previews, streaming URLs, videos, and playback restrictions.
- Trace the exact execution path from entering a search query to displaying a result and starting playback.
- Inspect browser-console errors, failed network requests, rejected promises, invalid responses, incorrect URL handling, and player lifecycle problems.
- Preserve all existing working features, the NovaMusic branding, and the current design unless an actual bug requires a change.
- Make targeted improvements wherever possible. Avoid replacing working modules unnecessarily.
- Do not invent API endpoints, pretend that an integration works, or create fake results to fill search pages.
- Never claim that tests passed unless they were actually executed.

If the repository is large, audit it module by module. Establish a working baseline before modifying the implementation.

## 3. BUILD A REAL MULTI-PROVIDER SEARCH ARCHITECTURE

Replace the current fragile search logic with a modular provider architecture that can grow over time.

Create or improve a unified search service with independent adapters for the sources that are actually available and permitted in the project.

Potential integrations to evaluate include:

- YouTube Data API for finding videos and retrieving their metadata, paired with the official YouTube embedded player.
- Audius API for catalog discovery and supported streaming.
- Spotify Web API and Spotify embeds for their permitted metadata and playback functionality.
- Saavn or other existing catalog integrations, provided the particular API and its use are authorized.
- OpenMusic or other existing providers after confirming their actual interfaces and playback capabilities.
- Additional documented music APIs with legitimate access to their catalogs.
- ListenFree, only if a documented, authorized integration is available and its applicable terms permit the intended use.

Do not assume that every named service provides a supported public API.

Do not rely on scraping search-engine pages, extracting private session endpoints, reverse-engineering undocumented streaming endpoints, impersonating other applications, bypassing access restrictions, or defeating DRM. If a service does not permit the intended integration, report the limitation and use an appropriate alternative.

### Required architecture

Implement the following logical components, adapting their names and locations to the existing project:

**A. Search Orchestrator**

Accepts a search request, determines the intended kind of search, calls compatible providers, aggregates their results, and returns a consistent response.

It must support parallel requests, individual provider timeouts, cancellation of obsolete searches, and graceful handling of partial provider failures.

One unavailable provider must not prevent results from other functioning providers from appearing.

**B. Provider Adapters**

Every provider must implement a consistent internal interface, such as:

- `searchTracks(query, options)`
- `getTrackDetails(trackId)`
- `getPlaybackSource(trackId)`
- `getRelatedTracks(trackId)`, when supported
- `getArtistDetails(artistId)`, when supported
- `getAlbumTracks(albumId)`, when supported
- `checkAvailability(trackId)`, where technically available

Use the real capabilities of each provider. Methods that a provider cannot support must return a documented unsupported result rather than fabricated data.

**C. Track Normalizer**

Convert every provider's response into a common internal track representation.

**D. Matching and Deduplication Engine**

Determine which results represent the same recording, different legitimate versions, or unrelated tracks.

**E. Ranking Engine**

Prioritize the best matching original and official recordings, using trustworthy evidence rather than arbitrary assumptions.

**F. Playback Resolver**

Select a playable source belonging to the selected recording. It must never silently substitute a different song merely because another source is easier to play.

**G. Provider Health Monitor**

Record non-sensitive diagnostic information about request failures, malformed responses, unavailable streams, timeouts, authentication errors, and provider availability.

Keep secrets, access tokens, and private credentials out of logs.

## 4. MAKE SEARCH ACCURATE, COMPREHENSIVE, AND INTELLIGENT

The search system must do more than search for exact text.

### A. Support different search intentions

Recognize whether the user is searching for:

- A specific song.
- An artist.
- An album.
- A movie soundtrack.
- A genre.
- A mood.
- A language.
- A devotional collection.
- A party playlist.
- A collection of popular songs.
- A particular official music video.
- A combination of artist, title, language, and version.

For example, queries such as these should be handled intelligently:

- `original Hindi party hits`
- `latest popular Bollywood songs`
- `Hanuman bhajans`
- `romantic Hindi songs`
- `Punjabi dance hits`
- `song title + artist name`
- `official music video + song title`

These are search examples, not hardcoded result lists.

For a broad query, retrieve actual matching tracks and arrange them according to relevance, availability, recording authenticity, and reliable popularity signals.

Do not return a random set of songs simply because the query contains words such as "party", "popular", or "hits".

### B. Improve query understanding

Implement:

- Case-insensitive matching.
- Whitespace normalization.
- Punctuation normalization.
- Unicode-aware text processing.
- Common spelling correction.
- Reasonable handling of transliteration between scripts.
- Artist-name aliases where supported by reliable metadata.
- Alternate title matching.
- Movie title and soundtrack matching.
- Search suggestions based on actual catalog results.
- Safe query reformulation when an initial request returns too few useful matches.

For example, Hindi songs may be searched using Devanagari, Romanized Hindi, common alternate spellings, or a combination of these.

Do not translate or rewrite song titles so aggressively that the engine starts matching unrelated recordings.

### C. Search more than the first page

Inspect the current implementation for artificial result limits, incorrect pagination, premature termination, provider-specific defaults, or filters that discard too many results.

Implement proper provider pagination wherever supported.

If the first page is insufficient, retrieve additional pages within reasonable request limits.

Use a staged search strategy:

1. Search for the exact title and artist.
2. Search supported alternate spellings.
3. Expand the query using relevant album, film, language, or artist metadata.
4. Retrieve additional pages when useful.
5. Merge results and remove duplicate representations.
6. Rank the remaining results.

Stop unnecessary requests when sufficient high-quality results have been found.

Implement request debouncing, cancellation, caching of permitted metadata, and provider-specific rate-limit handling.

Do not silently suppress valid results because the first provider returned no matches.

### D. Never fabricate search results

Only return identifiable recordings supported by real provider responses.

If an API fails, show the available results from other providers.

If all sources fail, show an honest, useful error and a retry option.

Do not fill the interface with hardcoded popular songs, fake artists, incomplete track objects, or placeholder streaming URLs.

## 5. CREATE A STRONG OFFICIAL-SONG AND RECORDING MATCHING SYSTEM

This is one of the most important parts of NovaMusic.

A matching title alone does not prove that two results contain the same recording.

For each track, collect as much reliable metadata as its provider actually supplies:

- Canonical track title.
- Primary artist.
- Featured artists.
- Album.
- Release date or year.
- Recording duration.
- ISRC, if available and trustworthy.
- Provider name.
- Provider-specific track ID.
- Provider-specific recording or video URL.
- Official artist or label identity, when verifiable.
- Version or remix designation.
- Language and genre, where available.
- Provider's popularity or engagement indicators, where genuinely supported.
- Explicit preview or full-track availability information, when supplied.
- Availability by market or account, when relevant.

Use this metadata to identify the best match for a requested recording.

### Original recording preference

By default, prioritize the authentic original or officially released version when the user has searched for that song without specifying a remix or alternate version.

Recognize version terms such as:

- DJ remix.
- Club remix.
- Cover.
- Karaoke.
- Instrumental.
- Slowed.
- Sped up.
- Nightcore.
- Reverb edit.
- Live performance.
- Acoustic version.
- Tribute.
- Fan-made edit.
- Lyrics-only video.

Do not categorically reject every recording with these terms. An alternate version may be legitimate and may be exactly what the user searches for.

Instead, understand the requested version and rank accordingly.

When the user searches for an unqualified original song, demote unrelated alternate versions. When the user explicitly requests a remix, let an appropriate matching remix rank highly.

### Verify official content carefully

A title containing "Official" is not sufficient evidence of authenticity.

Use the strongest signals available, including:

- Recognized artist or label identity.
- Official artist-channel information.
- Reliable catalog metadata.
- Recording identifiers.
- Exact artist and title agreement.
- Consistent album and release information.
- Plausible duration.
- Verified video-to-recording correspondence.

Do not label a track as official unless there is supporting evidence.

Do not mistake auto-generated catalog entries, topic-channel uploads, or other legitimate distribution formats for fake content merely because they were not uploaded to a conventional artist channel.

The system must distinguish legitimate distribution from misleading impersonation and unrelated uploads.

## 6. REMOVE DUPLICATES AND CLEAN THE DEFAULT CATALOG

The current search results contain too many duplicate, irrelevant, misleading, and unwanted entries.

Implement robust deduplication.

### Exact duplicates

Merge multiple representations of the same track in a single search result when the evidence establishes that they represent the same recording.

### Similar but different recordings

Do not merge different recordings simply because they have similar titles.

Examples of legitimate differences include remastered releases, live performances, acoustic versions, alternate languages, and officially released remixes.

Use recording identifiers, metadata similarity, artist correspondence, duration, and other reliable evidence to distinguish them.

### Result presentation

For the default search view:

- Display one primary result for each confidently identified recording.
- Prefer the best-supported official version.
- Suppress obvious duplicates.
- Demote unrelated, misleading, broken, or low-confidence results.
- Do not let unrelated remixes overwhelm an original-song search.
- Keep the interface uncluttered.

When multiple providers carry the same recording, make their playback options available through the same track where appropriate rather than presenting several visually identical cards.

Preserve legitimate alternate recordings in a separate versions or alternatives interface.

Do not permanently destroy tracks, playlists, saved music, or user history just because they are currently considered low quality.

Do not classify a song as unwanted solely because it is unfamiliar or has a low number of plays.

## 7. RANK RESULTS USING REAL EVIDENCE

Build a ranking system that prioritizes:

1. Match to the requested title and artist.
2. Confidence that it is the requested recording.
3. Official or otherwise reliable catalog evidence.
4. Whether the recording is available for actual playback.
5. Consistency between duration, album, artist, and other metadata.
6. Relevant, verifiable popularity signals.
7. User preferences and listening history where available.
8. Whether the recording is an exact duplicate or an unwanted alternate version.

Do not depend on a single provider's popularity field.

Provider popularity measures may be missing, unavailable, differently defined, or subject to API changes. Use multiple available signals carefully, and distinguish measured data from estimates.

Where genuine view counts, chart positions, or provider engagement metrics are available and permitted, use them as supporting signals rather than proof of authenticity.

Never manufacture play counts, popularity statistics, verification badges, or artist identities.

The default experience should emphasize popular, authentic, relevant recordings without permanently excluding legitimate music simply because it is less popular.

## 8. FIX THE 30-SECOND TO ONE-MINUTE PLAYBACK PROBLEM

Investigate this issue as a separate, high-priority bug.

Do not assume that one particular cause explains every failure.

Trace the selected track from the search result through source resolution, player initialization, playback, and error recovery.

Inspect whether the current code:

- Uses a preview URL instead of a full-track source.
- Treats a preview as a complete recording.
- Confuses track IDs between providers.
- Generates incorrect or expired stream URLs.
- Replaces a working source with a fallback prematurely.
- Switches providers after a fixed timeout.
- Changes audio quality after a failed request.
- Runs overlapping playback requests.
- Reuses stale URLs from an earlier track.
- Registers duplicate event handlers.
- Handles `timeupdate`, `ended`, `error`, or similar events incorrectly.
- Has incorrect duration metadata.
- Creates broken blob URLs or fails to clean up previous resources.
- Encounters authentication, CORS, rate-limit, or network problems.
- Confuses a restricted or unavailable track with a playable track.
- Resets the player when components re-render.
- Changes the selected recording when a queue or recommendation update occurs.

Test the actual behavior in the browser.

### Explicit preview detection

Identify preview-only sources using the provider's documented metadata wherever possible.

Compare expected track duration with actual source duration when both are available.

A short track is not automatically a preview, so do not rely on a duration threshold alone.

When a source is preview-only:

- Mark it explicitly as a preview.
- Display the available preview duration.
- Do not advertise it as complete playback.
- Do not pretend that replaying the same preview will provide a full song.
- Search for another authorized source of the same recording.
- If no suitable full recording is available, explain that limitation.

If a genuine full-track source fails after playback begins, diagnose the actual failure and attempt recovery only with a verified, authorized alternative for the same recording.

**Never switch to an unrelated recording merely to keep the progress bar moving.**

## 9. FIX AUDIO QUALITY AND STREAM STABILITY

The selected recording must remain the same throughout playback.

Inspect every code path that may replace a source, request a new quality level, reload a player, or respond to a playback error.

When the provider supports quality selection, choose the highest appropriate quality that is actually available and permitted, subject to network conditions and device capabilities.

Use the provider's supported adaptive-streaming or playback mechanism when required.

Do not bypass DRM or access restrictions, invent higher-quality URLs, or claim a quality level that the source does not provide.

Do not switch silently from a full recording to a preview, low-quality copy, or unrelated recording.

If a fallback is necessary, verify that it belongs to the same recording and offers an acceptable, authorized playback experience.

If a transparent recovery cannot be performed safely, display a clear error and let the user retry or choose a verified alternative.

Prevent unnecessary player reloads, stale source selection, duplicate requests, and abrupt audio interruptions.

Ensure that the selected track's title, artist, album art, duration, and playback source remain synchronized.

## 10. BUILD A RELIABLE PLAYBACK RESOLVER

Do not make search directly responsible for playback.

Implement a dedicated resolver that determines which sources are valid for a specific track.

For each source, distinguish between:

- Searchable metadata only.
- An officially embedded playback option.
- A full-track stream that the application is authorized to use.
- A preview-only source.
- A restricted or unavailable recording.
- A source requiring user authentication.
- An unsupported playback method.
- A failed or expired source.

These states must not be treated as interchangeable.

Before starting playback, confirm that the source provides the required playback method and that the application's integration is permitted.

Use provider-specific adapters instead of one giant function containing unrelated URL rules.

Handle provider failures independently.

The resolver must never assume that the presence of a track ID guarantees the availability of a usable audio stream.

### Fallback behavior

Use a carefully controlled sequence:

1. Prefer the selected recording's best verified playback source.
2. If unavailable, inspect other providers for the same recording.
3. Verify artist, title, version, and recording identity.
4. Prefer a complete recording over a preview when authorized full playback exists.
5. Attempt the verified alternative.
6. If no suitable source exists, explain the reason and provide permitted alternatives.

Do not create endless fallback loops.

Do not silently change the meaning of the user's selection.

Maintain consistent state for the selected track, queue, source, duration, playback position, and error status.

## 11. ENSURE THE CORRECT SONG AND VIDEO PLAY TOGETHER

The audio and video must correspond to the same recording.

Do not search for a song and then blindly attach the first video with a similar title.

### YouTube playback

Use the official YouTube embedded player or IFrame Player API for YouTube videos.

Where supported, search for videos that can be embedded and played in the intended context.

Match the video to the selected song using:

- Recording identity.
- Exact or highly reliable title matching.
- Artist and album information.
- Duration.
- Official artist or label information.
- Relevant recording identifiers when available.

Prefer the official music video when the user selects music-video playback.

Avoid unrelated live performances, lyric uploads, DJ remixes, reactions, short clips, and fan-made videos when an appropriate official video can be identified.

If the exact official video is unavailable or cannot be embedded, communicate that limitation rather than pretending the wrong video is correct.

### Correct audio-video synchronization

Use these rules:

**Mode A — Official music-video playback**

When the selected source is a YouTube music video, let its official embedded player provide both audio and video. Do not extract the video's audio into a separate audio element.

**Mode B — Authorized audio plus matching video**

If NovaMusic has a separately authorized full-track audio source and a legitimate matching video source, the app may synchronize them only when the integration permits the combined experience and both correspond to the same recording.

Account for seek operations, pauses, buffering, track changes, playback restarts, and player errors.

**Mode C — No matching video**

Continue audio playback with the song's album artwork or an existing visualizer. Clearly distinguish this from an actual music video.

Never show an unrelated video merely to make the player appear more complete.

## 12. REMOVE UNWANTED PLAYER TEXT WITHOUT BREAKING PLATFORM RULES

NovaMusic should have a clean visual experience with no accidental duplicate lyrics, captions, metadata overlays, or unrelated text generated by its own interface.

Inspect the application for:

- Captions unintentionally enabled by application code.
- Duplicate title or artist overlays.
- Lyrics rendered over the wrong video.
- Stale text from the previous track.
- Duplicate player containers.
- Overlapping UI elements.
- Unwanted text caused by incorrect video selection.
- Captions or lyric components that are incorrectly bound to the selected track.

For NovaMusic-controlled caption or lyric components, ensure they are shown only when appropriate and that old content is cleared when a new track is selected.

For YouTube, optionally start with captions disabled where the supported player configuration allows it, while retaining the player's user-accessible caption functionality.

**Do not remove, cover, crop out, obscure, or alter required YouTube branding, attribution, copyright notices, controls, or platform-provided information.**

The deprecated `modestbranding` parameter must not be used as a supposed fix.

Keep NovaMusic's own branding separate from the embedded player. Make the surrounding interface visually consistent without manipulating the provider's mandatory elements.

If a provider offers its own supported clean playback interface, use that interface according to its documentation.

## 13. FIX PLAYBACK STATE, QUEUE, AND PLAYER LIFECYCLE BUGS

Audit the entire player lifecycle.

Test the following operations:

- Play.
- Pause.
- Resume.
- Seek.
- Next track.
- Previous track.
- Repeat one.
- Repeat all.
- Shuffle.
- Queue updates.
- Adding tracks to a playlist.
- Switching between audio and video modes.
- Changing the selected provider when supported.
- Recovering from an internet interruption.
- Replaying a failed track.
- Rapidly selecting multiple tracks.
- Opening and closing the player interface.
- Navigating between application pages.
- Reloading the application.

Ensure that an earlier asynchronous request cannot overwrite the source of a newer selected track.

Cancel outdated searches and playback resolutions when appropriate.

Ensure cleanup of timers, media event handlers, subscriptions, temporary URLs, and obsolete player instances.

Use a single, well-defined owner for each playback session.

Prevent two audio sources from playing simultaneously unless the intended design explicitly requires otherwise.

Keep the queue and displayed track metadata synchronized with the source that is actually playing.

## 14. IMPROVE ERROR MESSAGES AND RECOVERY

Replace generic errors such as "Song failed" with accurate, useful explanations.

Where the provider exposes sufficient information, distinguish:

- No matching recording found.
- Source unavailable.
- Preview-only playback.
- Network interruption.
- Provider timeout.
- Authentication required.
- Rate limit reached.
- Playback restricted in the current region.
- Playback unsupported by the provider.
- Video embedding unavailable.
- Unknown playback failure.

Do not expose private server details, API credentials, stack traces, or sensitive information to users.

Provide useful recovery actions such as retrying, finding another verified source, or opening the permitted provider page.

Do not repeatedly retry errors that will not be fixed by another request.

Keep diagnostic information in developer logs so real failures can be investigated.

## 15. IMPROVE SEARCH COVERAGE WITHOUT FILLING RESULTS WITH JUNK

A good music-search engine must balance relevance and coverage.

Search providers in parallel when appropriate. Use pagination, exact-title matching, sensible query expansion, and reliable deduplication.

Do not force every provider to return the same fixed number of tracks.

Handle different languages, alternate spellings, album names, artists, and soundtrack searches.

Do not exclude valid results because they lack an optional field.

Do not assume that a source with no popularity metadata is automatically fake.

Do not rank duplicate tracks more highly merely because the same recording appears through multiple providers.

Keep a distinction between:

- The canonical recording.
- Its provider-specific representations.
- Its authorized playback sources.
- Its associated official videos.
- Its legitimate alternate versions.

A failure in the playback provider must not erase valid search metadata from the search index.

A metadata match must not be treated as proof that playback will work.

Use a clear distinction between search availability and playback availability throughout the application.

## 16. API SECURITY AND PERFORMANCE

Inspect all existing API integrations and their deployment requirements.

- Store private API credentials in appropriate environment variables or a secure backend configuration.
- Never expose private provider secrets in frontend bundles, public repositories, or logs.
- Use the least-privileged credentials necessary.
- Use the provider's documented authentication and authorization methods.
- Respect provider quotas, rate limits, attribution requirements, and data-retention rules.
- Follow each provider's caching restrictions.
- Do not download or cache copyrighted audiovisual content unless the relevant rights and terms explicitly allow it.
- Never log full access tokens, refresh tokens, or authorization headers.
- Use request timeouts and cancellation.
- Avoid unnecessary repeated requests.
- Handle malformed JSON and unexpected API responses.
- Provide predictable error responses.
- Validate incoming parameters and external source URLs.
- Do not expose server-side credentials or internal implementation details in frontend errors.

If the current deployment has no backend but a secure backend is necessary for private credentials, explain the requirement and implement the smallest backend compatible with the project's existing deployment architecture.

Do not invent a backend or deployment dependency that the existing project cannot support.

## 17. DATABASE AND CANONICAL TRACK MODEL

Inspect the existing database or persistence layer before introducing a new one.

Reuse and improve the current storage implementation wherever practical.

A canonical recording should be distinguishable from its appearances on different providers.

A recommended logical structure includes:

**Canonical recording**
- Internal recording ID.
- Canonical title.
- Primary artist.
- Featured artists.
- Album.
- Release information.
- Duration, when verified.
- Recording identifier, when available.
- Version classification.
- Matching confidence.

**Provider representation**
- Provider name.
- Provider track ID.
- Provider URL.
- Provider metadata.
- Availability state.
- Preview/full-track classification.
- Metadata refresh information.

**Playback source**
- Source provider.
- Playback method.
- Authorization or availability state.
- Whether the source is preview-only.
- Source duration, when available.
- Last validation result, where supported.

**Associated video**
- Provider video ID.
- Video title.
- Channel or publisher information.
- Match confidence.
- Officialness evidence.
- Embed availability.

Do not assume these must be four separate database tables. Choose a schema consistent with the existing stack.

Do not persist temporary signed stream URLs indefinitely.

Do not merge different recordings just because their titles match.

Preserve existing user playlists and saved music during migrations.

## 18. CREATE AUTOMATED TESTS FOR REAL FAILURES

Do not finish after making code changes. Validate the fixes.

Use the testing framework already present in the project, adding suitable tools only when necessary.

Create tests for the following cases.

### Search tests

1. Exact song title and artist.
2. Song with alternate spellings.
3. Hindi song searched in Romanized Hindi.
4. Song searched using Devanagari.
5. Artist-only query.
6. Album and soundtrack query.
7. Broad music category query.
8. Duplicate tracks from multiple providers.
9. Original versus remix.
10. Legitimate alternate versions.
11. Empty results from one provider.
12. Timeout from one provider.
13. Malformed API responses.
14. Pagination beyond the first page.
15. Rate limiting.
16. Repeated typing and canceled searches.
17. Unavailable optional metadata.

### Playback tests

1. A complete, playable recording.
2. A preview-only source.
3. An expired or invalid source.
4. Playback starting and continuing without unexpected source replacement.
5. A real network interruption.
6. Recovery using an authorized source for the same recording.
7. Switching tracks before the previous request finishes.
8. Correct duration and progress information.
9. Correct pause, resume, and seek behavior.
10. Correct queue transitions.
11. Correct handling of video playback errors.
12. A recording whose video is unavailable.
13. An unavailable track with another verified provider source.
14. No suitable alternative source.
15. Repeated playback after a failure.

### Audio-video matching tests

1. Exact match between recording and official video.
2. Incorrect artist in a similarly titled video.
3. DJ remix offered instead of the original.
4. Short video clip offered instead of a complete music video.
5. Multiple official videos for the same recording.
6. Video unavailable for embedding.
7. Stale video metadata after changing tracks.
8. Lyrics or captions belonging to a different recording.

Use mocked provider responses for deterministic automated tests. Then perform real integration checks against the providers for which valid credentials and access are available.

Never pretend that a mocked test proves that a real streaming provider is working.

## 19. DEBUG THE EXISTING APPLICATION IN STAGES

Follow this order.

**Stage 1 — Audit**

Map the architecture, source files, APIs, current bugs, and deployment requirements. Identify the most likely root cause of every reported issue.

**Stage 2 — Establish a baseline**

Run the available tests, lint checks, type checks, and build. Record pre-existing failures.

**Stage 3 — Repair provider integrations**

Fix broken response parsing, invalid assumptions, incorrect IDs, request failures, and provider-specific playback resolution.

**Stage 4 — Repair search**

Implement reliable multi-provider search, query understanding, pagination, normalization, matching, deduplication, and ranking.

**Stage 5 — Repair playback**

Resolve preview/full-track confusion, broken URLs, unexpected source switching, stale state, player lifecycle errors, and incorrect duration handling.

**Stage 6 — Repair video integration**

Ensure that the selected official video actually corresponds to the selected recording and that provider branding and controls remain intact.

**Stage 7 — Improve errors and recovery**

Replace vague failures with meaningful status information and safe recovery behavior.

**Stage 8 — Test and regress**

Run automated tests, the production build, and available real-provider checks. Fix any regressions introduced by the changes.

Do not abandon a stage because another component was easier to edit.

## 20. DEFINITION OF DONE

The task is complete only when you have:

- Inspected the existing repository.
- Identified actual causes for the reported bugs.
- Improved the existing search implementation.
- Integrated only sources that the project can genuinely access and use.
- Implemented or repaired track normalization and duplicate handling.
- Improved the prioritization of authentic original recordings.
- Correctly distinguished full tracks from previews.
- Prevented silent substitution of unrelated recordings.
- Improved recovery from genuine playback errors.
- Ensured that official video playback corresponds to the intended recording.
- Preserved the applicable provider branding and controls.
- Added or updated automated tests.
- Run the available lint, type, test, and build commands.
- Fixed the failures introduced by your changes.
- Updated configuration examples and documentation where necessary.
- Preserved existing user data and working NovaMusic features.

Do not claim that every song in the world is available. Catalog access, regional licensing, authentication, provider availability, and playback restrictions differ. The objective is to maximize legitimate coverage while accurately communicating unavailable tracks.

## 21. REQUIRED FINAL REPORT

At the end, provide a concise but specific report with these sections:

**A. Root causes found**

List each confirmed bug, its real cause, and the affected files.

**B. Files changed**

List modified and added files and explain their purpose.

**C. Search improvements**

Explain the providers, matching logic, ranking, pagination, and duplicate handling that were actually implemented.

**D. Playback improvements**

Explain the preview handling, source resolution, error recovery, audio quality, player state, and video matching changes.

**E. Test results**

Report the exact tests, lint checks, type checks, build commands, and real-provider tests executed, including failures that remain.

**F. Environment variables**

List any required configuration variables using placeholder names only. Never reveal secrets.

**G. Remaining limitations**

Clearly identify unavailable APIs, untested integrations, restricted tracks, deployment requirements, and any unresolved defects.

**H. Launch instructions**

Explain how to run and deploy the updated NovaMusic application using its actual framework and existing deployment setup.

If a provider cannot be tested because credentials, access, or a live network connection are unavailable, explicitly say so.

Do not fabricate success reports, screenshots, playback tests, search results, API access, or performance measurements.

## FINAL DIRECTIVE

Start by auditing the complete existing NovaMusic repository. Find the actual causes of the search, matching, and playback failures. Repair the existing application, verify every important change, and preserve the existing design and working features.

**Prioritize correctness, reliable full-track playback, accurate official-song matching, high-quality search results, real provider integrations, and maintainable code over cosmetic changes or unnecessary rewrites.**

Do not stop after producing a plan. Implement the changes in the available codebase and provide evidence from the tests you actually run.