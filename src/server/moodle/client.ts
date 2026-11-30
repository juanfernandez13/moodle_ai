import { load } from 'cheerio';
import { MoodleHttp, MoodleError } from './http.ts';
import type { HttpOptions } from './http.ts';
import { isLoginPage, readForm, requirePage } from './forms.ts';

/**
 * The name Moodle shows for the signed-in person, or '' when the page does not say. The footer line "You are logged in as
 * <name>" (div.logininfo) exists in every theme; Boost 4.1 no longer prints the name in the user menu, older themes do (.usertext).
 */
export function personName(html: string): string {
  const $ = load(html);
  const text = $('.logininfo a[href*="/user/"]').first().text() || $('.usertext').first().text();
  return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export class MoodleClient {
  readonly http: MoodleHttp;
  private name = '';
  constructor(base: string, options?: HttpOptions) { this.http = new MoodleHttp(base, options); }
  async login(username: string, password: string): Promise<{ name: string }> {
    const start = await this.http.text('/login/index.php');
    const $ = load(start), token = $('input[name="logintoken"]').attr('value');
    if (!token || token.length > 256) throw new MoodleError('unsupported_login', 'O formulário de autenticação Moodle não é suportado.');
    const html = await this.http.post('/login/index.php', [['logintoken', token], ['username', username], ['password', password], ['anchor', '']]);
    if (isLoginPage(html) || !this.sesskey(html)) { this.http.clear(); throw new MoodleError('invalid_credentials', 'Usuário ou senha inválidos, ou autenticação adicional necessária.'); }
    this.name = personName(html);
    return { name: this.name };
  }
  async alive(): Promise<boolean> {
    const html = await this.http.text('/my/');
    return !isLoginPage(html) && Boolean(this.sesskey(html));
  }
  async logout(): Promise<void> {
    try { const html = await this.http.text('/my/'), key = this.sesskey(html); if (key) await this.http.text(`/login/logout.php?sesskey=${encodeURIComponent(key)}`); }
    finally { this.http.clear(); }
  }
  private sesskey(html: string): string | undefined {
    const key = load(html)('input[name="sesskey"]').attr('value') ?? /"sesskey"\s*:\s*"([A-Za-z0-9]+)"/.exec(html)?.[1];
    return key && /^[A-Za-z0-9]{1,128}$/.test(key) ? key : undefined;
  }
  async timezone(): Promise<string> {
    const html = await this.http.text('/user/edit.php'); requirePage(html);
    const $ = load(html);
    // $CFG->forcetimezone: Moodle shows the zone as static text and keeps only the person's own value in a hidden field.
    const forced = $('#fitem_id_forcedtimezone').length > 0 || ($('select[name="timezone"]').length === 0 && $('input[type="hidden"][name="timezone"]').length > 0);
    if (forced) {
      const zone = zoneFromText($('#fitem_id_forcedtimezone .form-control-static').first().text());
      if (!zone) throw new MoodleError('forced_timezone_unreadable', 'O Moodle usa um fuso horário fixo e não foi possível lê-lo. Peça ao administrador do Moodle para informar o fuso da instalação.');
      return zone;
    }
    let zone = readForm(html, 'form:has([name="timezone"])').fields.get('timezone');
    if (!zone || zone === '99') {
      // "Server timezone" names the zone in its own label ("Server timezone (America/Sao_Paulo)"), which any teacher can read.
      zone = serverZoneFromLabel($('select[name="timezone"] option[value="99"]').first().text());
      if (!zone) zone = await this.siteZone();
    }
    if (!zone) throw new MoodleError('unknown_timezone', 'Não foi possível determinar o fuso Moodle para editar as datas.');
    if (!validZone(zone)) throw new MoodleError('unsupported_timezone', 'O fuso configurado no Moodle não é suportado. Ajuste o perfil Moodle antes da prévia.');
    return zone;
  }
  /** The site setting needs administrator rights; a teacher who is refused gets a way forward instead of a permission error. */
  private async siteZone(): Promise<string | undefined> {
    const needsProfile = () => new MoodleError('timezone_needs_profile', 'Seu perfil Moodle usa o “fuso do servidor” e o Moodle não informou qual é. Em Perfil > Editar perfil, escolha o fuso horário (por exemplo, America/Fortaleza), salve e tente de novo.');
    let site: string;
    try { site = await this.http.text('/admin/settings.php?section=locationsettings'); requirePage(site); }
    catch (error) {
      if (error instanceof MoodleError && ['moodle_permission', 'moodle_http_error'].includes(error.code)) throw needsProfile();
      throw error;
    }
    return load(site)('select[name="s__timezone"] option[selected]').attr('value');
  }
}
const validZone = (zone: string): boolean => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } };
/**
 * Moodle labels Etc/GMT+3 as "UTC-3" (core_date::get_localised_timezone): whole hours only, with the sign inverted in the IANA
 * name. Half-hour offsets have no Etc zone, so they stay unknown.
 */
function offsetZone(text: string): string | undefined {
  const match = /^(?:UTC|GMT)\s*([+\-−–])\s*(\d{1,2})$/.exec(text.trim());
  if (!match) return undefined;
  const hours = Number(match[2]);
  const zone = hours === 0 ? 'Etc/GMT' : `Etc/GMT${match[1] === '+' ? '-' : '+'}${hours}`;
  return validZone(zone) ? zone : undefined;
}
const ianaName = (text: string): string | undefined => /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(text) && validZone(text) ? text : undefined;
/** A zone as Moodle prints it on its own: an IANA name or a "UTC-3" style offset. */
export function zoneFromText(text: string): string | undefined {
  const value = text.replace(/\s+/g, ' ').trim();
  return ianaName(value) ?? offsetZone(value) ?? serverZoneFromLabel(value);
}
/** The zone in parentheses at the end of the label, whatever the language; anything Intl does not know is ignored. */
export function serverZoneFromLabel(label: string): string | undefined {
  for (const match of [...label.matchAll(/\(([^()]+)\)/g)].reverse()) {
    const zone = match[1]!.trim();
    const found = ianaName(zone) ?? offsetZone(zone);
    if (found) return found;
  }
  return undefined;
}
