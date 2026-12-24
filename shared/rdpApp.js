// Settings of an app that opens a published Windows program (RemoteApp).

const HOST = '[a-z0-9_](?:[a-z0-9_.-]{0,251}[a-z0-9_])?';
const HOST_PATTERN = new RegExp(`^${HOST}(?::[0-9]{1,5})?$`, 'i');
// No control or line separator characters: a line break would add settings to a signed file.
const PROGRAM_PATTERN = /^[^\p{C}\p{Zl}\p{Zp}|"]{1,128}$/u;

export const RDP_DEFAULTS = Object.freeze({ rdp_server: '', rdp_program: '', rdp_gateway: '', rdp_clipboard: true, rdp_drives: false });

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const flag = (value, fallback) => (value === undefined || value === null ? fallback : value === true || value === 1);

/** Columns of an RDP app from user input, or `{ error, code }`. Fields left out keep the value in `current`. */
export function parseRdpSettings(input, current = null) {
  const pick = (field) => text(input[field] ?? current?.[field]);
  const settings = {
    rdp_server: pick('rdp_server').toLowerCase(),
    // Files usually show the program as "||Name": accept that form too.
    rdp_program: pick('rdp_program').replace(/^\|\|/, ''),
    rdp_gateway: pick('rdp_gateway').toLowerCase(),
    rdp_clipboard: Number(flag(input.rdp_clipboard ?? current?.rdp_clipboard, true)),
    rdp_drives: Number(flag(input.rdp_drives ?? current?.rdp_drives, false)),
  };
  if (!HOST_PATTERN.test(settings.rdp_server)) return { error: 'Enter a valid server name', code: 'rdp_server_invalid' };
  if (!PROGRAM_PATTERN.test(settings.rdp_program)) return { error: 'Enter a valid program name', code: 'rdp_program_invalid' };
  if (settings.rdp_gateway && !HOST_PATTERN.test(settings.rdp_gateway)) return { error: 'Enter a valid gateway name', code: 'rdp_gateway_invalid' };
  return { settings };
}
