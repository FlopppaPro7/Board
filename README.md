# Board

A simple infinite whiteboard that runs in the browser. Plain HTML/CSS/JS, no build step — host the folder anywhere (Vercel, GitHub Pages) or open it from a local server.

## Features
- Tools: select/move, hand (pan), pen, eraser, line, arrow, rectangle, ellipse, text
- Color palettes (Default, Markers, Pastel, Neon, Earth, Grayscale, Chalk) + custom picker + **My colors**
- Per-page background color and pattern (none / dots / grid / lines)
- Pages strip: add, duplicate, reorder, clear, delete
- Save / open `.board` files (all pages in one file)
- **TV mode** (for touch-screen TVs): the toolbar, colors, pages and file buttons all fold into one small cube.
  Tap the cube to open it (tabs: Tools / Color / Pages / File), drag it anywhere on the board. The cube shows the
  current tool and color. Pin button keeps it open while you draw; drag the corner grip to resize it
  (width and height, double-tap the grip to reset). Finger-friendly: bigger touch areas around lines and handles, palm rejection,
  double-tap to edit text, two-finger pinch/pan. Turns on by itself on touch-first screens.

## Mouse / touch (left click only)
- Hand tool or two-finger drag to move around, pinch or −/+ buttons to zoom, **Fit** to see everything
- Select: click, drag to move, drag corner squares to resize, round handle to rotate
- **Hold** on the board or on a page thumbnail = menu (same as right-click)

## Keyboard (Blender-style)
| Key | Action |
| --- | --- |
| V P E L T H, 1–8 | tools |
| G / S / R | move / scale / rotate selection (X/Y lock axis, Ctrl snaps, click/Enter confirm, Esc/right-click cancel) |
| Shift+D | duplicate and move |
| X / Delete | delete |
| A / Alt+A | select all / none |
| Ctrl+Z, Ctrl+Shift+Z | undo, redo |
| Ctrl+C / Ctrl+V | copy / paste |
| Ctrl+S, Ctrl+Shift+S, Ctrl+O | save, save as, open |
| [ ] | smaller / bigger |
| Page Up / Page Down | previous / next page |
| Home | fit view |
| Middle mouse | pan (Ctrl+middle = zoom), wheel = zoom |
