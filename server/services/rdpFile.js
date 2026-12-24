import { signRdpFile } from './rdpSigning.js';

// Lines of the .rdp file of an app. Everything an app does not ask for is written as off:
// Windows also offers resources that the file does not mention.
export function buildRdpLines(app) {
  // The app name is free text: anything that could start a new line becomes a space.
  const name = app.name.replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  return [
    'allow desktop composition:i:1',
    'allow font smoothing:i:1',
    `alternate full address:s:${app.rdp_server}`,
    'alternate shell:s:rdpinit.exe',
    'devicestoredirect:s:',
    'disableremoteappcapscheck:i:1',
    `drivestoredirect:s:${app.rdp_drives ? '*' : ''}`,
    `full address:s:${app.rdp_server}`,
    ...(app.rdp_gateway ? [
      `gatewayhostname:s:${app.rdp_gateway}`,
      'gatewayprofileusagemethod:i:1',
      'gatewayusagemethod:i:2', // only when the server cannot be reached directly
    ] : []),
    'prompt for credentials on client:i:1',
    'promptcredentialonce:i:0',
    `redirectclipboard:i:${app.rdp_clipboard ? 1 : 0}`,
    'redirectcomports:i:0',
    `redirectdrives:i:${app.rdp_drives ? 1 : 0}`,
    'redirectposdevices:i:0',
    'redirectprinters:i:0',
    'redirectsmartcards:i:0',
    'redirectwebauthn:i:0',
    'remoteapplicationmode:i:1',
    `remoteapplicationname:s:${name}`,
    `remoteapplicationprogram:s:||${app.rdp_program}`,
    'span monitors:i:1',
    'usbdevicestoredirect:s:',
    'use multimon:i:1',
  ];
}

export const buildRdpFile = (app) => signRdpFile(buildRdpLines(app));
