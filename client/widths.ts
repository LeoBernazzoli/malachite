// The window's widths: the note's minimum and the side panels', for the kit's usePanelFit.
// The note's minimum width: about 45 characters of its prose at the usual size, the shortest line that still reads as
// a paragraph (app.css lays the note's foot on two rows there). In a narrower window Files and Links fold to their slim
// bars (the kit's usePanelFit), the last opened kept while it fits, Files before Links when neither has been opened.
// What the row takes besides: the rail (the kit's `rail`, a bar at the bottom below its RAIL_BREAK), the frame's
// gutter after it, the bay's padding round the note.
export const NOTE_MIN = 360,
  FILES_W = 262,
  LINKS_W = 300,
  GUTTER = 14,
  ROW_FIXED = GUTTER + 2 * (GUTTER + 1);
