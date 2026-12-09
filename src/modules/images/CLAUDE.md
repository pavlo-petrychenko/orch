# modules/images

The image store for events, and the diagrams that fill it. Files are named by their
content: `<orch home>/images/<sha256 first 16 hex>.<png|jpg|gif|webp>`. The same bytes
stored twice are one file, so an id never changes and an agent cannot pick a path.

- `services/imageStore` - `store(bytes)`: sniffs the type from the first bytes (SVG is refused), 8 MB cap
- `services/diagramRender` - runs mermaid-cli or `dot`, work files in `images/.render` named by source hash
- `utils/compilerCommand` - mermaid `-b white -s 3`, dot `-Tpng -Gdpi=130`; commands from `[images]` in config
- `operations/renderDiagram` - MCP `orch_render_diagram`: refuses a diagram that does not compile, with the
  compiler's error; returns the id and the PNG itself (base64 in `image`, which the MCP server turns into an
  image the agent can look at; null over 3 MB)
- `operations/attachImage` - MCP `orch_attach_image {path}`
- The daemon runs the compilers, so its PATH must reach them: set `images.mermaid_command` and `images.dot_path` when it does not
