# Что нужно сделать для knji.art

## Как устроено (так же, как tas3d.uz)
- **Домен** куплен в sayt.uz (регистратор Namecheap). В sayt.uz указаны только NS-серверы Cloudflare: `coleman.ns.cloudflare.com`, `kehlani.ns.cloudflare.com`.
- **DNS** — в Cloudflare (аккаунт Ikenji.cg@gmail.com, тот же, где tas3d.uz). Все записи в режиме «DNS only» (серое облако): с прокси GitHub не выпустит сертификат.
- **Сайт** — GitHub Pages из ветки `main` репозитория `ikenjicg-afk/knji-site`, домен задан файлом `CNAME`.

| Тип | Имя | Значение |
|---|---|---|
| A | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153` |
| CNAME | `www` | `ikenjicg-afk.github.io` |
| TXT | `_github-pages-challenge-ikenjicg-afk` | код подтверждения домена из GitHub |

## 1. GitHub
- [x] Репозиторий `ikenjicg-afk/knji-site` (Public), основа залита в `main`.
- [x] Settings → Pages: Deploy from a branch, `main`, `/ (root)`; Custom domain `knji.art`.
- [ ] Подтвердить домен: аватар → Settings → Pages → knji.art → **Verify** (TXT-запись уже в DNS, GitHub должен её увидеть после обновления DNS).

## 2. DNS
- [x] knji.art добавлен в Cloudflare, записи из таблицы выше, все «DNS only».
- [x] В sayt.uz прописаны NS Cloudflare (08.12.2026).
- [ ] Cloudflare показывает домен как **Active** (обычно 1–2 часа после смены NS).

## 3. HTTPS
- [ ] В Settings → Pages появилось «DNS check successful».
- [ ] Сертификат выпущен — включить **Enforce HTTPS**.
- [ ] https://knji.art и https://www.knji.art открывают сайт, http:// переводит на https://.

## 4. Проверка сайта
- [ ] В `.github/workflows/site-check.yml` раскомментировать блоки `schedule` и `push`.
- [ ] Actions → Site check → Run workflow — должно быть зелёным.

## 5. Решить до начала дизайна
- [ ] **Языки:** как в tas3d (русский основной + английский и узбекский собираются скриптом) или английский основной?
- [ ] **Разделы:** например, обо мне, работы, услуги, контакты.
- [ ] **Материалы:** работы (рендеры, видео, шоурил), фото, тексты, ссылки (Instagram, Telegram, Behance/ArtStation…), почта для связи.
- [ ] **Шрифт:** в tas3d стоит Helvetica — для сайта на неё нужна веб-лицензия (см. `fonts/README.txt` в tas3d-site). Купить лицензию или взять свободный шрифт.
- [ ] **Айдентика:** логотип/знак, иконка сайта (сейчас временная), картинка для превью ссылок (OG-cover, в tas3d есть `tools/og-cover`).
- [ ] По желанию: почта на домене (например, hello@knji.art) — потребует MX-записей в DNS.

## 6. При запуске настоящего сайта
- [ ] Убрать `<meta name="robots" content="noindex">` из `index.html`.
- [ ] Добавить иконки и `site.webmanifest`, мета-теги Open Graph и schema.org (как в tas3d).
- [ ] Если языков несколько — перенести `tools/build_lang.py` из tas3d-site и добавить страницы в `PAGES` в `tools/site_check.py`.
- [ ] Обновить `sitemap.xml`.
