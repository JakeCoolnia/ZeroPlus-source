import { useState } from 'react';
import { ArrowLeftRight, Pencil, Pin, Plus, Shield, Trash2 } from 'lucide-react';
import { useAction, useApp, useDevices, useForwards, useGuard, usePinholes, useReservations } from '../../state';
import { eero, eeroMore, idFromUrl } from '../../lib/api';
import { deviceName, isValidIp, isValidMac } from '../../lib/format';
import { Badge, Button, Card, Empty, ErrorState, Field, Input, Modal, Notice, PageHeader, Segmented, Select, Skeleton, TableWrap, Toggle } from '../../components/ui';

export default function Reservations() {
  const [tab, setTab] = useState<'reservations' | 'ports' | 'ipv6'>('reservations');
  return (
    <div className="page">
      <PageHeader title="Reservations & ports" subtitle="Give devices fixed IP addresses and open ports to the internet"
        actions={<Segmented<'reservations' | 'ports' | 'ipv6'> value={tab} onChange={setTab} options={[{ value: 'reservations', label: 'IP reservations' }, { value: 'ports', label: 'Port forwarding' }, { value: 'ipv6', label: 'IPv6 firewall' }]} />} />
      {tab === 'reservations' ? <ReservationsTab /> : tab === 'ports' ? <PortsTab /> : <Ipv6Tab />}
    </div>
  );
}

/** IPv6 pinholes: one port or range open through the IPv6 firewall to one device. */
function Ipv6Tab() {
  const { nid } = useApp();
  const { data: rules, error, refetch } = usePinholes();
  const { devices } = useDevicePicker();
  const { run, busy } = useAction();
  const guard = useGuard();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ device: '', port: '', protocol: 'tcp' });
  const deviceByUrl = (url: string) => devices.find((d) => d.url === url || idFromUrl(d.url) === idFromUrl(url));
  const portOk = (p: string) => { const m = p.trim().match(/^(\d+)(?:-(\d+))?$/); return !!m && +m[1] >= 1 && +(m[2] ?? m[1]) <= 65535 && +m[1] <= +(m[2] ?? m[1]); };
  const sorted = [...(rules ?? [])].sort((a, b) => parseInt(a.port) - parseInt(b.port));
  return (
    <>
      <Card title="IPv6 firewall rules" icon={Shield} subtitle="With IPv6, devices have public addresses. These rules let traffic through the firewall to one device."
        actions={<Button variant="primary" size="sm" icon={Plus} onClick={() => { setForm({ device: '', port: '', protocol: 'tcp' }); setOpen(true); }}>Add rule</Button>} pad={false}>
        {error && !rules ? <ErrorState error={error} onRetry={refetch} /> : !rules ? <div style={{ padding: 16 }}><Skeleton h={100} /></div> : !sorted.length ? (
          <Empty icon={Shield} title="No IPv6 rules">Add one only when an app needs inbound IPv6 connections.</Empty>
        ) : (
          <TableWrap label="IPv6 firewall rules" maxHeight={520}>
            <table className="table">
              <thead><tr><th>Device</th><th className="num">Port</th><th>Protocol</th><th className="actions" /></tr></thead>
              <tbody>
                {sorted.map((p) => {
                  const d = deviceByUrl(p.device);
                  return (
                    <tr key={p.url}>
                      <td style={{ fontWeight: 560 }}>{d ? deviceName(d) : idFromUrl(p.device)}</td>
                      <td className="num mono">{p.port}</td>
                      <td><Badge>{String(p.protocol).toLowerCase() === 'both' ? 'TCP + UDP' : String(p.protocol).toUpperCase()}</Badge></td>
                      <td className="actions">
                        <Button size="sm" variant="ghost" icon={Trash2} loading={busy === `del:${p.url}`} title="Remove rule" onClick={async () => {
                          if (await guard({ title: 'Remove IPv6 rule?', body: `Port ${p.port} closes for ${d ? deviceName(d) : 'this device'} over IPv6.`, confirmLabel: 'Remove', danger: true }))
                            run(`del:${p.url}`, () => eeroMore.deletePinhole(p), 'IPv6 rule removed.');
                        }} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>
      <Modal open={open} title="Add IPv6 rule" onClose={() => setOpen(false)} footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="primary" disabled={!form.device || !portOk(form.port)} loading={busy === 'add'}
          onClick={async () => { const d = devices.find((x) => x.mac === form.device); if (d && await run('add', () => eeroMore.addPinhole(nid!, d.url, form.protocol, form.port.trim()), 'IPv6 rule added.')) setOpen(false); }}>Add rule</Button>
      </>}>
        <Field label="Device"><Select value={form.device} onChange={(v) => setForm({ ...form, device: v })} options={[{ value: '', label: 'Choose a device…' }, ...devices.map((d) => ({ value: d.mac, label: deviceName(d) }))]} /></Field>
        <div className="grid g-2 mt-16" style={{ gap: 10 }}>
          <Field label="Port" hint="One port or a range, e.g. 7780-7809" error={form.port && !portOk(form.port) ? 'Use 1–65535 or a range.' : null}><Input className="mono" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} /></Field>
          <div className="field"><span className="field-label">Protocol</span>
            <Segmented value={form.protocol} onChange={(v) => setForm({ ...form, protocol: v })} options={[{ value: 'tcp', label: 'TCP' }, { value: 'udp', label: 'UDP' }, { value: 'both', label: 'Both' }]} />
          </div>
        </div>
      </Modal>
    </>
  );
}

/** Edit a reservation's address or name; port forwards on the old address follow it. */
function EditReservationModal({ r, onClose }: { r: any; onClose(): void }) {
  const { run, busy } = useAction();
  const [ip, setIp] = useState(r.ip ?? '');
  const [desc, setDesc] = useState(r.description ?? '');
  return (
    <Modal open title="Edit reservation" onClose={onClose} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={!isValidIp(ip) || (ip === r.ip && desc === (r.description ?? ''))} loading={busy === 'save'}
        onClick={async () => { if (await run('save', () => eeroMore.updateReservation(r, { ip: ip.trim(), description: desc.trim() }), 'Reservation saved.')) onClose(); }}>Save</Button>
    </>}>
      <Field label="MAC address"><Input className="mono" value={r.mac} disabled /></Field>
      <div className="grid g-2 mt-16" style={{ gap: 10 }}>
        <Field label="IP address" error={ip && !isValidIp(ip) ? 'Enter a valid IPv4 address.' : null}><Input className="mono" value={ip} onChange={(e) => setIp(e.target.value)} /></Field>
        <Field label="Description"><Input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
      </div>
      {ip !== r.ip && <div className="mt-16"><Notice tone="info">Port forwards on {r.ip} move to the new address with it.</Notice></div>}
    </Modal>
  );
}

function DeleteReservationModal({ r, forwards, onClose }: { r: any; forwards: number; onClose(): void }) {
  const { run, busy } = useAction();
  const [withForwards, setWithForwards] = useState(false);
  return (
    <Modal open title="Remove reservation?" onClose={onClose} width={460} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button variant="danger" loading={busy === 'del'} onClick={async () => { if (await run('del', () => eeroMore.deleteReservationWithForwards(r, withForwards), 'Reservation removed.')) onClose(); }}>Remove</Button>
    </>}>
      <p style={{ marginTop: 0 }}>{r.ip} goes back into the shared pool. The device gets a DHCP address the next time it joins.</p>
      {forwards > 0 && (
        <label className="check" style={{ margin: '8px 0 0' }}>
          <input type="checkbox" checked={withForwards} onChange={(e) => setWithForwards(e.target.checked)} />
          Also remove the {forwards} port forward{forwards === 1 ? '' : 's'} to this address
        </label>
      )}
    </Modal>
  );
}

function useDevicePicker() {
  const { data: devices } = useDevices();
  const sorted = [...(devices ?? [])].sort((a, b) => deviceName(a).localeCompare(deviceName(b)));
  return { devices: sorted, options: [{ value: '', label: 'Choose a device…' }, ...sorted.map((d) => ({ value: d.mac, label: `${deviceName(d)}${d.ip ? ` (${d.ip})` : ''}` }))] };
}

function ReservationsTab() {
  const { nid } = useApp();
  const { data: list, error, refetch } = useReservations();
  const { devices, options } = useDevicePicker();
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ device: '', mac: '', ip: '', description: '' });
  const [editing, setEditing] = useState<any>(null);
  const [deleting, setDeleting] = useState<any>(null);
  const { data: fwds } = useForwards();

  const pick = (mac: string) => {
    const d = devices.find((x) => x.mac === mac);
    setForm({ device: mac, mac: d?.mac ?? '', ip: d?.ip ?? '', description: d ? deviceName(d) : '' });
  };
  const err = form.ip && !isValidIp(form.ip) ? 'Enter a valid IPv4 address.' : form.mac && !isValidMac(form.mac) ? 'Enter a valid MAC address.' : null;
  const nameOf = (mac: string) => { const d = devices.find((x) => x.mac?.toLowerCase() === mac?.toLowerCase()); return d ? deviceName(d) : null; };

  return (
    <>
      <Card title="IP reservations" icon={Pin} subtitle="These devices always get the same local IP address"
        actions={<Button variant="primary" size="sm" icon={Plus} onClick={() => { setForm({ device: '', mac: '', ip: '', description: '' }); setOpen(true); }}>Add reservation</Button>} pad={false}>
        {error && !list ? <ErrorState error={error} onRetry={refetch} /> : !list ? <div style={{ padding: 16 }}><Skeleton h={100} /></div> : list.length === 0 ? (
          <Empty icon={Pin} title="No reservations">Reserve an IP for printers, servers or anything you forward ports to.</Empty>
        ) : (
          <TableWrap label="Reservations">
            <table className="table">
              <thead><tr><th>Description</th><th>Device</th><th>IP address</th><th>MAC address</th><th className="actions" /></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.url ?? r.ip}>
                    <td style={{ fontWeight: 560 }}>{r.description || '—'}</td>
                    <td>{nameOf(r.mac) ?? <span className="muted">Not seen recently</span>}</td>
                    <td className="mono">{r.ip}</td>
                    <td className="mono muted">{r.mac}</td>
                    <td className="actions">
                      <Button size="sm" variant="ghost" icon={Pencil} title="Edit reservation" onClick={() => setEditing(r)} />
                      <Button size="sm" variant="ghost" icon={Trash2} title="Remove reservation" onClick={() => setDeleting(r)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      {editing && <EditReservationModal r={editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteReservationModal r={deleting} forwards={(fwds ?? []).filter((f) => f.ip === deleting.ip).length} onClose={() => setDeleting(null)} />}

      <Modal open={open} title="Reserve an IP address" onClose={() => setOpen(false)}
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={!!err || !form.ip || !form.mac} loading={busy === 'add'}
            onClick={async () => { if (await run('add', () => eero.addReservation(nid!, { ip: form.ip.trim(), mac: form.mac.trim().toLowerCase(), description: form.description.trim() }), 'Reservation added.')) setOpen(false); }}>
            Reserve IP
          </Button>
        </>}>
        <Field label="Device"><Select value={form.device} onChange={pick} options={options} /></Field>
        <div className="grid g-2" style={{ marginTop: 14 }}>
          <Field label="IP address"><Input className="mono" value={form.ip} placeholder="192.168.4.50" onChange={(e) => setForm({ ...form, ip: e.target.value })} /></Field>
          <Field label="MAC address"><Input className="mono" value={form.mac} placeholder="aa:bb:cc:dd:ee:ff" onChange={(e) => setForm({ ...form, mac: e.target.value })} /></Field>
        </div>
        <Field label="Description"><Input value={form.description} placeholder="e.g. Home server" onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        {err && <div className="field-error mt-8">{err}</div>}
      </Modal>
    </>
  );
}

function PortsTab() {
  const { nid } = useApp();
  const { data: list, error, refetch } = useForwards();
  const { data: reservations } = useReservations();
  const { devices, options } = useDevicePicker();
  const { run, busy } = useAction();
  const guard = useGuard();
  const [open, setOpen] = useState(false);
  const blank = { device: '', ip: '', description: '', gateway_port: '', client_port: '', protocol: 'tcp' };
  const [form, setForm] = useState(blank);

  // A single port (25565) or a range (7780-7809).
  const portOk = (p: string) => {
    const m = p.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return false;
    const a = +m[1], b = m[2] ? +m[2] : a;
    return a >= 1 && b <= 65535 && a <= b;
  };
  const err = form.ip && !isValidIp(form.ip) ? 'Enter a valid IPv4 address.' : (form.gateway_port && !portOk(form.gateway_port)) || (form.client_port && !portOk(form.client_port)) ? 'Use a port from 1 to 65535, or a range like 7780-7809.' : null;
  const reserved = new Set((reservations ?? []).map((r) => r.ip));

  return (
    <>
      <Card title="Port forwarding" icon={ArrowLeftRight} subtitle="Send traffic from the internet to a device on your network"
        actions={<Button variant="primary" size="sm" icon={Plus} onClick={() => { setForm(blank); setOpen(true); }}>Add port forward</Button>} pad={false}>
        {error && !list ? <ErrorState error={error} onRetry={refetch} /> : !list ? <div style={{ padding: 16 }}><Skeleton h={100} /></div> : list.length === 0 ? (
          <Empty icon={ArrowLeftRight} title="No port forwards">Open a port only when an app or game server needs one.</Empty>
        ) : (
          <TableWrap label="Port forwards">
            <table className="table">
              <thead><tr><th>Name</th><th>Device IP</th><th className="num">External port</th><th className="num">Internal port</th><th>Protocol</th><th>Enabled</th><th className="actions" /></tr></thead>
              <tbody>
                {list.map((f) => (
                  <tr key={f.url ?? `${f.ip}:${f.gateway_port}`}>
                    <td style={{ fontWeight: 560 }}>{f.description || '—'}</td>
                    <td className="mono">{f.ip}{!reserved.has(f.ip) && <Badge tone="warn" title="This IP isn’t reserved, so the device could get a different address.">Not reserved</Badge>}</td>
                    <td className="num mono">{f.gateway_port}</td>
                    <td className="num mono">{f.client_port}</td>
                    <td><Badge>{String(f.protocol ?? 'tcp').toUpperCase() === 'BOTH' ? 'TCP + UDP' : String(f.protocol ?? 'tcp').toUpperCase()}</Badge></td>
                    <td><Toggle checked={f.enabled !== false} disabled={busy === `en:${f.url}`} label="Enabled"
                      onChange={(v) => run(`en:${f.url}`, () => eero.updateForward(nid!, f, { enabled: v }), v ? 'Port forward enabled.' : 'Port forward disabled.')} /></td>
                    <td className="actions">
                      <Button size="sm" variant="ghost" icon={Trash2} loading={busy === `del:${f.url}`} title="Delete" onClick={async () => {
                        if (await guard({ title: 'Delete port forward?', body: `Port ${f.gateway_port} will close.`, confirmLabel: 'Delete', danger: true }))
                          run(`del:${f.url}`, () => eero.deleteForward(nid!, f), 'Port forward deleted.');
                      }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Card>

      <Modal open={open} title="Add port forward" onClose={() => setOpen(false)}
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={!!err || !form.ip || !form.gateway_port} loading={busy === 'add'}
            onClick={async () => {
              // eero takes ports as strings so ranges ("7780-7809") work too.
              const body = { ip: form.ip.trim(), description: form.description.trim(), gateway_port: form.gateway_port.trim(), client_port: (form.client_port || form.gateway_port).trim(), protocol: form.protocol, enabled: true };
              if (await run('add', () => eero.addForward(nid!, body), 'Port forward added.')) setOpen(false);
            }}>Add forward</Button>
        </>}>
        <Field label="Device"><Select value={form.device} onChange={(mac) => { const d = devices.find((x) => x.mac === mac); setForm({ ...form, device: mac, ip: d?.ip ?? form.ip, description: form.description || (d ? deviceName(d) : '') }); }} options={options} /></Field>
        <div className="grid g-2" style={{ marginTop: 14 }}>
          <Field label="Device IP"><Input className="mono" value={form.ip} placeholder="192.168.4.50" onChange={(e) => setForm({ ...form, ip: e.target.value })} /></Field>
          <Field label="Name"><Input value={form.description} placeholder="e.g. Game server" onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="External port" hint="One port or a range, e.g. 7780-7809"><Input className="mono" value={form.gateway_port} placeholder="25565" onChange={(e) => setForm({ ...form, gateway_port: e.target.value })} /></Field>
          <Field label="Internal port" hint="Leave blank to match the external port"><Input className="mono" value={form.client_port} placeholder={form.gateway_port || 'same'} onChange={(e) => setForm({ ...form, client_port: e.target.value })} /></Field>
        </div>
        <Field label="Protocol"><Segmented value={form.protocol} onChange={(v) => setForm({ ...form, protocol: v })} options={[{ value: 'tcp', label: 'TCP' }, { value: 'udp', label: 'UDP' }, { value: 'both', label: 'TCP + UDP' }]} /></Field>
        {err && <div className="field-error mt-8">{err}</div>}
        {form.ip && !reserved.has(form.ip) && <div className="notice notice-warn mt-16">Reserve this device’s IP first so the forward keeps working after a restart.</div>}
      </Modal>
    </>
  );
}
