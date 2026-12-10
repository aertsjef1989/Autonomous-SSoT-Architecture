# XI. Signal Design System

**Focus:** Visual Language, Token Architecture & Live Browser Studio

---

## 1. Launch Live (GitHub Pages)

All Signal editors are zero-install, standalone browser builds with built-in surface switching between `16:9` Slides and `A4` Docs:

* **[Launch Signal Studio (16:9 Slides)](signal/02_studio/signal-studio.html)**: Full canvas slide editor with 6 switchable themes, vector devices, 41 templates, native `.pptx` export, and one-click `Send to Docs` handoff into Signal Press.
* **[Launch Signal Press (A4 Docs)](signal/press/index.html)**: Companion portrait `A4` document designer targeting editable `.docx`, Google Docs, selectable-text Dark/Light PDF, inline-CSS Email HTML, and Markdown.
* **[Launch Signal Slide Studio (Parametric Templates)](signal/02_studio/signal-slide-studio.html)**: Fast talking-point-to-slide archetype composer with `.pptx` and `Send to Docs` handoff.
* **[Launch Signal Gallery](signal/02_studio/signal-gallery.html)**: Interactive browser for the Signal machine visual vocabulary and template library.

---

## 2. Core Architecture

| Layer | Path | Purpose |
| :--- | :--- | :--- |
| **Cross-Surface Standard** | `DESIGN_SYSTEM_Signal/00_cross_surface_standard/` | Unified styling rules for documents, spreadsheets, wikis, and code |
| **Specification** | `DESIGN_SYSTEM_Signal/01_spec/` | Eleven formal design-language specifications |
| **Browser Studio** | `DESIGN_SYSTEM_Signal/02_studio/` | Standalone HTML editors (`signal-studio.html`, `signal-gallery.html`) |
| **Rendering Engine** | `DESIGN_SYSTEM_Signal/03_engine/` | Kit, model, renderers, and manifests |
| **Templates & Devices** | `DESIGN_SYSTEM_Signal/04_templates/` & `05_devices/` | 41 slide templates across 6 groups + 56 SVG device drawings |
| **Design Tokens** | `DESIGN_SYSTEM_Signal/06_tokens/` | Palette and geometry tokens in 6 formats (including `console` and `print` variants) |

## 3. Colour Semantics

| Token | Hex | Meaning |
| :--- | :--- | :--- |
| **Cyan** | `#21E0DC` | Active safeguard or system behaving as specified |
| **Pink** | `#F0245C` | Silent failure mode, active fault, or the guard that prevents it (never decorative) |
| **Console Ground** | `#08090D` | High-contrast dark ground for dense technical diagrams |
| **Print Ink** | `#14161C` | Ink-on-white standard for rendered documentation |
