# Current work

- [ ] Fix large-source generation reference validation without truncation; align worst-case call planning, clarify stage errors, and verify regression tests and browser generation.

- [x] Speed up large-source generation with larger bounded analysis parts and avoid rescanning unchanged source text during progress updates; 88 tests pass, 4.3-million-character coverage and desktop/mobile flow verified with mocked AI output; 40-call ceiling retained.

- [x] Add economical bounded analysis, complete call estimates and pre-inference safety checks; 86 tests pass, credit-failure recovery and desktop/mobile controls verified with mocked AI responses.

- [x] Verify Figma export completeness against received data; missing layers, truncated text and actual 6001-layer browser download checked (Figma response mocked).
- [x] Add in-app AI layer and reusable-component analysis with bounded sequential processing; real Gateway browser call verified on synthetic data.
- [x] Show import steps and recovery messages; 81 tests pass, desktop/mobile browser flows checked.

- [x] Add bounded hierarchical reference analysis for large four-source generation, explicit cost consent, progress and cancellation; source coverage, final assembly and controls verified by the passing test suite.

- [x] Add conservative Figma CSS cleanup with savings, undo and malformed-input protection; 54 tests pass, uploaded CSS and desktop/mobile browser behavior verified (generation response mocked).

- [x] Add an isolated compact sample with four matching sources; loading and generation checked in the browser (generation response mocked).

- [x] Add three post-import code inputs and generation results.
- [x] Connect four-source generation to Lovable AI with validated streaming output.
- [x] Verify tests, large CSS, cancellation, downloads and live AI generation.
- [x] Raise the four-source budget to 8 MB; verify multi-megabyte forwarding, exact byte boundaries and 100,000-line browser input without truncation (AI output mocked for this large-input check).
