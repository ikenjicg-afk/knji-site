# knji.art: запуск и что осталось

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
- [x] Домен knji.art подтверждён: аватар → Settings → Pages → Verified domains.

## 2. DNS
- [x] knji.art добавлен в Cloudflare, записи из таблицы выше, все «DNS only».
- [x] В sayt.uz прописаны NS Cloudflare (08.12.2026).
- [x] Cloudflare активировал домен.

## 3. HTTPS
- [x] В Settings → Pages: «DNS check successful».
- [x] **Enforce HTTPS** включён.
- [x] https://knji.art открывает сайт, www и http:// переводят на https://knji.art/.

## 4. Проверка сайта
- [x] Ежедневная проверка включена (`.github/workflows/site-check.yml`).
- [x] Actions → Site check — зелёный.

## 5. Дизайн (ветка `design`)
Решено 08.12.2026:
- [x] Язык — только английский.
- [x] Светлый тёплый серый фон, чёрный текст, тонкие линии, крупная типографика — по референсам пользователя (меню-список DARKER, «Contact me», модульная сетка EXPLORE, «Liam Bennett»).
- [x] Разделы: Works, Services, About, Contact. Связь — почта и соцсети, без формы.
- [x] Шрифт — Helvetica. До покупки веб-лицензии стоит системный стек `"Helvetica Neue", Helvetica, Arial`: на Mac и iPhone это настоящая Helvetica, на Windows и Android — Arial.
- [x] Ничего не брать с сайта tas3d: ни фото, ни тексты.
- [x] Сверстана страница: имя на всю ширину, блок Featured, список работ с окном проекта, услуги, About, контакты, мобильное меню.

## 6. Нужно от Кенджи, чтобы заменить заглушки
- [ ] **Работы:** для каждого проекта — название, тип, год, город, клиент (если можно), 2–3 предложения и 3+ рендера (лучшее — горизонтальный 16:9 или 21:9).
- [ ] **Featured:** какой проект показывать первым и 3 кадра к нему (вертикальный 4:5, деталь 3:2, вертикальный 2:3).
- [ ] **About:** портрет (вертикальный 4:5), 2 коротких абзаца о себе, опыт в годах, программы.
- [ ] **Услуги:** проверить 4 пункта (Exterior, Interior, Animation, Art direction) и тексты к ним.
- [ ] **Контакты:** какая почта на сайте. Если `hello@knji.art` — включить бесплатную переадресацию Cloudflare Email Routing на личную почту. Нужны ли Telegram, Behance, ArtStation.
- [ ] **Шрифт:** купить веб-лицензию Helvetica (или Helvetica Now / Neue Haas Grotesk), положить файлы в `fonts/` и подключить `@font-face`.

## 7. При запуске настоящего сайта
- [ ] Слить ветку `design` в `main`.
- [ ] Убрать `<meta name="robots" content="noindex">` из `index.html`.
- [ ] Рендеры: в списке и на страницах — ч/б, цвет при наведении (`.reveal` / `data-reveal-hover` уже в коде); на телефоне сразу в цвете.
- [ ] Добавить иконки и `site.webmanifest`, мета-теги Open Graph (картинка для превью ссылок), обновить `sitemap.xml` и `404.html` под светлый дизайн.
