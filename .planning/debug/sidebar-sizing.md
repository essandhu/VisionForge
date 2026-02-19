---
status: investigating
trigger: "Investigate the sidebar sizing/resizability issue in the VisionForge model registry UI"
created: 2026-02-19T00:00:00Z
updated: 2026-02-19T00:00:00Z
---

## Current Focus

hypothesis: Multiple compounding issues — wrong v4 API usage, incorrect numeric defaultSize interpretation, and a layout container not filling the viewport correctly
test: Static code analysis of App.tsx, package.json, and the installed library's type definitions and compiled source
expecting: Confirmed root causes; ready to prescribe fixes
next_action: Write resolution section

## Symptoms

expected: Left sidebar is resizable, wide enough to display model cards, toolbar buttons (HuggingFace button), and other content
actual: Sidebar is not resizable and renders too narrow to display content correctly
errors: None thrown — the issue is silent (wrong rendering, not a runtime error)
reproduction: Open the app; observe the left panel
started: Since the react-resizable-panels library was installed

## Evidence

- timestamp: 2026-02-19T00:00:00Z
  checked: package.json — dependency declaration
  found: "react-resizable-panels": "^4.6.4"
  implication: v4 is intentionally installed

- timestamp: 2026-02-19T00:00:00Z
  checked: node_modules/react-resizable-panels/package.json
  found: Installed version is exactly 4.6.4; exports field is empty (single main entry point)
  implication: This is a true v4 install, not a v3 masquerading as v4

- timestamp: 2026-02-19T00:00:00Z
  checked: node_modules/react-resizable-panels/dist/react-resizable-panels.d.ts — exported symbols
  found: Library exports: Group, Panel, Separator, useDefaultLayout, isCoarsePointer, and related types. No PanelGroup, no PanelResizeHandle exports exist.
  implication: The v4 API is Group/Panel/Separator (with orientation= on Group). This is confirmed correct.

- timestamp: 2026-02-19T00:00:00Z
  checked: src/App.tsx line 2 — import statement
  found: `import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from "react-resizable-panels";`
  implication: The imports use the correct v4 symbols but alias them to old v3 names (PanelGroup, PanelResizeHandle). This is cosmetically confusing but does not cause a functional bug by itself, because the actual v4 exports are used.

- timestamp: 2026-02-19T00:00:00Z
  checked: src/App.tsx line 47 — Group (PanelGroup) usage
  found: `<PanelGroup orientation="horizontal" className="flex-1 min-h-0">`
  implication: `orientation="horizontal"` is correct for v4. The `flex-1 min-h-0` classes are applied to the Group. HOWEVER — the Group's own source code (compiled CJS) unconditionally overrides height/width/display/flexDirection. The Group renders: `style={{height:"100%",width:"100%",overflow:"hidden",...customStyle,display:"flex",flexDirection:"row",flexWrap:"nowrap",...}}`. This means it already wants to be 100% of its parent. The parent div has `flex flex-col min-h-screen pb-8`, so `flex-1` on the PanelGroup should work — but `min-h-0` is a critical hint for flex children.

- timestamp: 2026-02-19T00:00:00Z
  checked: Compiled Panel source (CJS) — Panel outer div style
  found: Panel renders TWO divs. Outer div has hardcoded style: `{minHeight:0, maxHeight:"100%", height:"auto", minWidth:0, maxWidth:"100%", width:"auto", border:"none", borderWidth:0, padding:0, margin:0, display:"flex", flexBasis:0, flexShrink:1, overflow:"hidden", flexGrow: <computed from layout>}`. Inner div gets the `className` prop and has: `{maxHeight:"100%", maxWidth:"100%", flexGrow:1, ...customStyle}`.
  implication: The `className` prop on `<Panel>` is applied to the INNER div, not the outer flex item. This is a critical v4 behavioral change vs v3.

- timestamp: 2026-02-19T00:00:00Z
  checked: src/App.tsx line 49 — left Panel props
  found: `<Panel defaultSize={25} minSize={15} maxSize={40}>`
  implication: defaultSize={25} is a raw number. Per v4 type definitions and source: "Numeric values are assumed to be pixels." The source code confirms this: `case"number": return [e, "px"]`. So defaultSize={25} means 25 PIXELS, not 25%. This is the primary cause of the sidebar rendering too narrow.

- timestamp: 2026-02-19T00:00:00Z
  checked: src/App.tsx line 64 — right Panel props
  found: `<Panel defaultSize={75}>`
  implication: Same problem — 75 means 75px, not 75%. Both panels get tiny pixel sizes instead of percentages.

- timestamp: 2026-02-19T00:00:00Z
  checked: v4 Separator source — how it applies styles
  found: Separator div gets hardcoded style: `{flexBasis:"auto", flexGrow:0, flexShrink:0, touchAction:"none", cursor:<computed>}`. It also registers with the Group via `registerSeparator` and listens to pointer events on the document. The resize hit-target is computed from the space between adjacent Panel elements' bounding rects, expanded to a minimum of 10px (fine pointer) / 20px (coarse pointer).
  implication: When Panel sizes are wrong (25px instead of 25%), the panels barely exist. The Separator's hit-region — which is the gap between them — may also collapse or be positioned incorrectly, making drag undetectable. This explains why resizing appears broken.

- timestamp: 2026-02-19T00:00:00Z
  checked: src/App.tsx line 61 — Separator (PanelResizeHandle) usage
  found: `<PanelResizeHandle className="w-1 bg-gray-800 hover:bg-blue-500 transition-colors cursor-col-resize" />`
  implication: The `className` is applied directly to the Separator div's outer element. The `cursor-col-resize` Tailwind class adds `cursor: col-resize`. However, the v4 Separator source may override the cursor via its own `cursor` style property (set to `not-allowed` when disabled). For the enabled case the cursor prop is undefined in the inline style, so the Tailwind `cursor-col-resize` class should win. The `w-1` class adds `width: 4px` — but the Separator's own style has `flexBasis: "auto"` and `flexShrink:0`, `flexGrow:0`. In a flex-row context, `width: 4px` from Tailwind should be applied to the outer div and work. HOWEVER: v4 Separator docs say "The following properties cannot be overridden: flex-grow, flex-shrink". So the 4px width itself is fine, but any attempt to set flex-grow/shrink via Tailwind would be overridden.

- timestamp: 2026-02-19T00:00:00Z
  checked: src/App.tsx — outer layout container
  found: Root div: `className="flex flex-col min-h-screen bg-gray-950 text-gray-100 pb-8"`. Group: `className="flex-1 min-h-0"`. No explicit height set on #root or html/body.
  implication: `min-h-screen` makes the outer div at least 100vh tall, but it does NOT make it exactly fill the viewport when there is the StatusBar at the bottom. The `pb-8` (32px padding) is correct for the fixed StatusBar clearance. However, `flex-1 min-h-0` on the Group inside `flex-col` means "take remaining space, allow shrinking below content size" — this pattern is generally correct for flex children. The issue is that the outer div uses `min-h-screen` not `h-screen`, so it can grow taller than the viewport. For a proper fixed-height layout (no scroll on the outer container), `h-screen` is more appropriate than `min-h-screen`.

- timestamp: 2026-02-19T00:00:00Z
  checked: ModelRegistryPanel.tsx — inner content layout
  found: Root div: `relative flex flex-col h-full bg-gray-900 border-r border-gray-800`. All children use flex-shrink-0 for fixed elements and flex-1 for the list area.
  implication: `h-full` on the inner component relies on the Panel's inner div being 100% tall, which it is (maxHeight:"100%", flexGrow:1). This part is correct. The panel content itself is well-structured.

- timestamp: 2026-02-19T00:00:00Z
  checked: v4 Group source — className application
  found: Group passes `className` directly to its outer div. The outer div style always includes height/width/display/flexDirection overrides — so custom height/width via className on Group are overridden by the library's inline styles.
  implication: `className="flex-1 min-h-0"` on PanelGroup: `flex-1` sets `flex-grow:1` which is fine (the inline style does NOT set flexGrow on the Group). `min-h-0` sets `min-height:0` which coexists with the library's `height:"100%"`. No conflict.

## Eliminated

- hypothesis: The aliasing of Group→PanelGroup and Separator→PanelResizeHandle in imports causes the wrong components to be used
  evidence: The aliases are purely cosmetic. The underlying exports (Group, Panel, Separator) are the correct v4 components. TypeScript would error if wrong.
  timestamp: 2026-02-19T00:00:00Z

- hypothesis: The Separator is not rendering at all (no DOM node)
  evidence: The Separator component always renders a div with role="separator" and registers with the Group context. Since Panel and Group render correctly, Separator will also render. The problem is the hit-region being too small due to tiny panel sizes.
  timestamp: 2026-02-19T00:00:00Z

- hypothesis: orientation="horizontal" is the wrong v4 prop (should be direction=)
  evidence: The v4 type definitions confirm `orientation` is the correct GroupProps field. `direction` does not exist in v4. The current code uses `orientation="horizontal"` which is correct.
  timestamp: 2026-02-19T00:00:00Z

- hypothesis: CSS conflicts from Tailwind preventing panels from rendering at correct size
  evidence: The library uses inline styles with highest specificity for critical flex properties. Tailwind classes cannot override `flexGrow`, `flexBasis`, `display`, `flexDirection`, `flexWrap`, `overflow` on the Group's div. No conflicting CSS found in index.css (minimal, just tailwind base/utilities). The problem is not CSS conflict — it is the numeric defaultSize interpretation.
  timestamp: 2026-02-19T00:00:00Z

## Resolution

root_cause: |
  THREE compounding issues, in order of severity:

  ISSUE 1 (PRIMARY — CRITICAL): Wrong numeric units for defaultSize/minSize/maxSize props
  In react-resizable-panels v4, plain numeric values like `defaultSize={25}` are interpreted as PIXELS, not percentages.
  The v4 source code (`it()` function): `case "number": return [e, "px"]`.
  The v4 documentation confirms: "Numeric values are assumed to be pixels. Strings without explicit units are assumed to be percentages."

  Current code:
    <Panel defaultSize={25} minSize={15} maxSize={40}> → 25px sidebar, 15px min, 40px max
    <Panel defaultSize={75}>                            → 75px content area

  The sidebar renders at 25px wide (not 25% of the viewport). This is why:
  - It is too narrow to display content
  - The Separator's computed hit-region (the gap between panels) is also tiny/wrong, making dragging non-functional

  Fix: Use string percentages — defaultSize="25%" minSize="15%" maxSize="40%"
  (Or use the layout system's percentage values: defaultSize="25" works only if passed as a string without %, which v4 treats as percentage by the rule "Strings without explicit units are assumed to be percentages")

  ACTUALLY — re-reading the source: `case "string": ... e.endsWith("%") ? [t, "%"] : ... [t, "%"]` — strings without units default to "%". So `defaultSize="25"` (string) = 25%, but `defaultSize={25}` (number) = 25px.

  ISSUE 2 (SECONDARY — SIGNIFICANT): Outer container uses min-h-screen instead of h-screen
  The outer div uses `min-h-screen flex-col` which allows the content to push the page taller than the viewport. For an IDE-like panel layout that should exactly fill the viewport (no page-level scroll), `h-screen` should be used instead. This ensures the Group takes exactly the remaining height after the StatusBar, making the layout truly full-screen.

  ISSUE 3 (MINOR — UX): Misleading import aliases
  `import { Panel, Group as PanelGroup, Separator as PanelResizeHandle }` masks the v4 API with v3 naming conventions. This creates a maintenance hazard — future developers may think v3 props (like `direction=` on PanelGroup) are valid. Using the canonical v4 names directly improves readability.

fix: |
  CHANGE 1 — Fix defaultSize/minSize/maxSize to use string percentages (REQUIRED):

  Before:
    <Panel defaultSize={25} minSize={15} maxSize={40}>
    <Panel defaultSize={75}>

  After:
    <Panel defaultSize="25%" minSize="280px" maxSize="40%">
    <Panel defaultSize="75%">

  For minSize, using a pixel value like "280px" is better than "15%" because it ensures the sidebar always has enough room for the toolbar buttons regardless of window width. The HuggingFace button + Load Model button row requires at least ~240-260px. 280px gives comfortable margin.

  CHANGE 2 — Fix outer container height (RECOMMENDED):

  Before: `className="flex flex-col min-h-screen bg-gray-950 text-gray-100 pb-8"`
  After:  `className="flex flex-col h-screen bg-gray-950 text-gray-100"`

  And move the StatusBar clearance to the PanelGroup's container instead of padding:
  The StatusBar is fixed-positioned, so the main content area needs bottom clearance.
  Option A: Keep pb-8 on the outer div (works with h-screen if StatusBar is fixed).
  Option B: Give StatusBar a z-index and let panels scroll behind it.

  With `h-screen` the div is exactly the viewport height. `pb-8` still creates 32px of internal bottom padding, which is correct for the fixed status bar. So the final outer div should be:
  `className="flex flex-col h-screen bg-gray-950 text-gray-100 pb-8"`

  CHANGE 3 — Clean up import aliases (RECOMMENDED for maintainability):

  Before:
    import { Panel, Group as PanelGroup, Separator as PanelResizeHandle } from "react-resizable-panels";

  After:
    import { Group, Panel, Separator } from "react-resizable-panels";

  And update JSX usage: PanelGroup → Group, PanelResizeHandle → Separator

  FINAL App.tsx layout section:
  ```tsx
  import { Group, Panel, Separator } from "react-resizable-panels";

  // In JSX:
  <div className="flex flex-col h-screen bg-gray-950 text-gray-100 pb-8">
    <Group orientation="horizontal" className="flex-1 min-h-0">
      {/* Left sidebar: Model Registry */}
      <Panel defaultSize="25%" minSize="280px" maxSize="40%">
        <ModelRegistryPanel ... />
      </Panel>

      {/* Resize handle */}
      <Separator className="w-1 bg-gray-800 hover:bg-blue-500 transition-colors cursor-col-resize" />

      {/* Main content area */}
      <Panel defaultSize="75%">
        <div className="h-full overflow-y-auto">
          ...
        </div>
      </Panel>
    </Group>

    <DevConsole ... />
    <StatusBar ... />
  </div>
  ```

verification: Not yet applied — this is a diagnosis-only session

files_changed: []
