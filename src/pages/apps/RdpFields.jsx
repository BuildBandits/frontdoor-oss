const INPUT = 'w-full px-3 py-2 border border-sky-200 dark:border-sky-800 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500 font-mono text-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-400 dark:focus-visible:ring-sky-600';
const LABEL = 'block text-sm font-medium text-sky-800 dark:text-sky-200 mb-1';

// Connection settings of an app that opens a published Windows program.
export default function RdpFields({ form, setForm, a }) {
  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));
  const input = (field, label, placeholder, required = true) => (
    <div>
      <label htmlFor={field} className={LABEL}>{label}</label>
      <input id={field} type="text" value={form[field]} onChange={(e) => set(field, e.target.value)} placeholder={placeholder} required={required} spellCheck={false} autoCapitalize="none" className={INPUT} />
    </div>
  );
  const option = (field, label, help) => (
    <label className="flex items-start gap-2 text-sm text-sky-900 dark:text-sky-100 cursor-pointer">
      <input type="checkbox" checked={form[field]} onChange={(e) => set(field, e.target.checked)} className="mt-0.5 rounded-sm border-gray-300 dark:border-gray-600 focus:ring-accent" />
      <span>{label}{help && <span className="block text-xs text-sky-700 dark:text-sky-300">{help}</span>}</span>
    </label>
  );

  return (
    <div className="p-3 space-y-3 bg-sky-50 dark:bg-sky-950/40 rounded-xl border border-sky-100 dark:border-sky-900/50">
      <div className="grid gap-4 sm:grid-cols-3">
        {input('rdp_server', a.rdpServer, 'rds01.contoso.com')}
        {input('rdp_program', a.rdpProgram, 'ExampleApp')}
        {input('rdp_gateway', a.rdpGateway, 'gateway.contoso.com', false)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {option('rdp_clipboard', a.rdpClipboard)}
        {option('rdp_drives', a.rdpDrives, a.rdpDrivesHelp)}
      </div>
      <p className="text-xs text-sky-700 dark:text-sky-300">{a.rdpHelp}</p>
    </div>
  );
}
