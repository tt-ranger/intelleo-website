// What the editor is editing (from the page URL and token) and the state its handlers share.

export const TOKEN = document.querySelector('meta[name="desk-token"]').content;

const params = new URLSearchParams(location.search);

export const KIND = params.has('draft') ? 'draft' : 'article';

export const REF = params.get('draft') ?? params.get('article');

// Editor state that the handlers reassign, on one object so the client modules can share it.
export const state = {
  D: null, // the editor document (scripts/publishing/edit-doc.mjs)
  IMAGES: {}, // { hero, figures[] } as data URLs
  removed: [], // sources removed in this session, to flag what still cites them
  candidate: null, // a new hero image waiting to be used: { id, preview, alt, credit }
  chosen: null, // the candidate the editor chose
  dirty: false,
  blockers: [],
  issues: [], // the blockers classified: { text, class, severity }
  autosaveTimer: null,
  autosaving: null, // the request in flight
  autosaveFailed: false,
};

export const SVG = new Map(); // figure index -> { svg, problem }
