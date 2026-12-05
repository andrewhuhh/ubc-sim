// VPN, hosting and datacenter networks (CHAT_GUARD.vpn in protocol.js). A session whose request came from one of these
// autonomous systems is tagged (sessions.vpn): a guest on it keeps the new-player chat limits longer, can't message
// strangers until signed in, and its chat offences weigh double on the autoban ladder (server/autoban.js). Nothing is
// blocked outright. Cloudflare's own network (AS13335, WARP and iCloud Private Relay egress) is left out on purpose:
// too many ordinary phones use it.

/** Autonomous system numbers: consumer VPN operators first, then hosting and cloud networks. */
export const VPN_ASNS = new Set([
  207137, // Packethub S.A. (NordVPN)
  136787, // TEFINCOM S.A. (NordVPN)
  9009, // M247 (NordVPN, Surfshark, ProtonVPN, PIA and others)
  60068, 212238, // Datacamp / CDN77 (ProtonVPN, NordVPN, Windscribe)
  209854, // Cyberzone S.A. (Surfshark)
  16509, 14618, // Amazon AWS
  396982, // Google Cloud
  8075, // Microsoft Azure
  31898, // Oracle Cloud
  14061, // DigitalOcean
  63949, // Akamai Connected Cloud (Linode)
  20473, // Vultr (Choopa)
  16276, // OVH
  24940, // Hetzner
  51167, // Contabo
  60781, 28753, // Leaseweb
  12876, // Scaleway
  8560, // IONOS
  45102, // Alibaba Cloud
  132203, // Tencent Cloud
  36352, // ColoCrossing
  53667, // FranTech (BuyVM)
]);

/** Organisation names that mark a VPN or hosting network whatever its number. */
export const VPN_ORGS = /\bvpn\b|packethub|m247|datacamp|cdn77|hosting|datacenter|data center|colocation|\bvps\b|dedicated server|digitalocean|linode|vultr|choopa|hetzner|\bovh|contabo|leaseweb|amazon (web services|technologies)|google cloud|azure|oracle cloud|alibaba|tencent cloud|scaleway|proton ag|surfshark|private internet access|mullvad|express ?vpn/i;

/** Whether the request came from a VPN, hosting or datacenter network, from Cloudflare's request.cf. */
export function isVpn(request) {
  const cf = request?.cf;
  if (!cf) return false;
  return VPN_ASNS.has(Number(cf.asn)) || VPN_ORGS.test(String(cf.asOrganization || ''));
}
