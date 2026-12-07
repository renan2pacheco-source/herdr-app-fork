// One host snapshot per rendered frame.
//
// Every host read (spaces/panes/agents/terminals) copies the whole list into
// JS, and a single sidebar frame used to do that ~15 times across the spaces
// and agents sections. SheetSide.render() opens a frame, builds both
// sections, then closes it; reads inside the frame share one copy. Reads
// outside a frame (event handlers, menus) fall back to live reads.
import { agents as hostAgents, focused as hostFocused, panes as hostPanes, spaces as hostSpaces, terminals as hostTerminals } from "herdr";

let snap = null;

export function beginFrame() {
  snap = {
    spaces: hostSpaces(),
    panes: hostPanes(),
    agents: hostAgents(),
    terminals: hostTerminals(),
    focused: hostFocused(),
  };
  return snap;
}

export function endFrame() {
  snap = null;
}

export const snapSpaces = () => snap?.spaces ?? hostSpaces();
export const snapPanes = () => snap?.panes ?? hostPanes();
export const snapAgents = () => snap?.agents ?? hostAgents();
export const snapTerminals = () => snap?.terminals ?? hostTerminals();
export const snapFocused = () => snap?.focused ?? hostFocused();
