# Furniche — concept website

A high-end furniture storefront concept. The hero is a live 3D chair on a plinth: scrolling walks the camera
around it, zooming into details (bouclé, walnut arms, moulded back shell, brass feet), then shows measured
dimensions and ends in a configurator where fabric and frame change the model live.

Products, prices, places and copy are samples.

## Run it

It's a static site with ES modules, so it needs to be served over HTTP (not opened as a file):

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## What's in the page

- **Scroll tour** (`#aura`, 760vh tall, pinned stage): 7 camera keyframes, one full 360° lap. Copy, hotspots,
  dimension lines and the side rail are synced to scroll progress.
- **Configurator**: 5 upholsteries, 3 timbers, live price, add to bag, drag to turn the chair.
- **Collection** with category filters; each card has two rendered angles (hover to swap).
- **Shop the room**: a rendered living room with clickable hotspots and a room total.
- **Materials library**, **atelier** story with a 14-week production timeline, services, showrooms,
  newsletter, footer, bag drawer.
- **Showroom light**: morning, noon and dusk moods that cross-fade the 3D lights and re-tint the alcove.
- **Theme switch** in the nav: follow the system, or pin light or dark.
- **Centimetres or inches** on the dimensions chapter, applied to the specs and the measured drawing.
- Phone layout, dark mode, reduced-motion support (camera snaps between chapters), and a text-only
  fallback when WebGL is unavailable.
- Remembered on the visitor's own device: bag, chosen finish, light mood, units and theme (localStorage, and
  the page works without it).
- The chapter rail takes arrow, Home and End keys once focused.

## How it's built

No images ship with the site. Everything is generated in the browser:

| File | Role |
| --- | --- |
| `js/textures.js` | Procedural canvases: walnut/oak/ash grain, bouclé loops, velvet, leather, travertine, linen, plaster, floorboards |
| `js/furniture.js` | Furniture modelled in code (chair, sofa, coffee table, side table, lamp, pouf, sideboard) and their materials |
| `js/studio.js` | Offscreen renderer that "photographs" product cards, the room scene and the atelier close-up at load |
| `js/main.js` | The scroll-driven stage, configurator, bag, filters and the rest of the interface |
| `js/data.js` | Sample catalogue |
| `vendor/three.bundle.min.js` | three.js r187 with RoundedBoxGeometry, RoomEnvironment and mergeVertices (MIT, see `vendor/three.LICENSE`) |
| `fonts/` | Inter Tight variable (OFL) |

Camera keyframes live in `KEYS` in `js/main.js`: azimuth and elevation in degrees, distance in metres,
a target point on the model, and a horizontal frame offset that makes room for the copy.

## Production notes

For a real launch, swap the procedural models for photogrammetry or CAD-derived glTF files (Draco/KTX2
compressed), keep the same keyframe system, and replace the studio renders with real photography.
