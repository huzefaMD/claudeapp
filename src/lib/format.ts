export function fmtDateTime(d: Date) {
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}
