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
    let zone = readForm(html, 'form:has([name="timezone"])').fields.get('timezone');
    if (!zone || zone === '99') {
      const site = await this.http.text('/admin/settings.php?section=locationsettings'); requirePage(site);
      const $ = load(site), select = $('select[name="s__timezone"]');
      zone = select.find('option[selected]').attr('value');
    }
    if (!zone) throw new MoodleError('unknown_timezone', 'Não foi possível determinar o fuso Moodle para editar as datas.');
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); }
    catch { throw new MoodleError('unsupported_timezone', 'O fuso configurado no Moodle não é suportado. Ajuste o perfil Moodle antes da prévia.'); }
    return zone;
  }
}
