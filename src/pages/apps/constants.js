import { RDP_DEFAULTS } from '../../../shared/rdpApp.js';

export const emptyApp = { name: '', slug: '', description: '', long_description: '', icon: '📦', target_url: '', sort_order: 0, mode: 'redirect-plain', sso_endpoint: '', sso_method: 'GET', tags: [], ...RDP_DEFAULTS };

// Form values of the RDP settings of a saved app (null on apps of other modes).
export const rdpFormValues = (app) => ({
  rdp_server: app.rdp_server || '',
  rdp_program: app.rdp_program || '',
  rdp_gateway: app.rdp_gateway || '',
  rdp_clipboard: Boolean(app.rdp_clipboard ?? RDP_DEFAULTS.rdp_clipboard),
  rdp_drives: Boolean(app.rdp_drives ?? RDP_DEFAULTS.rdp_drives),
});
