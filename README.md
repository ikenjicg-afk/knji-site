# KNJI — личный сайт (knji.art)

Статичный сайт, устроен так же, как tas3d-site: `index.html`, папки `media/` и `fonts/`.
Публикуется через GitHub Pages: любое изменение в ветке `main` попадает на сайт примерно за минуту.

Сайт выложен в дизайне «proof sheet»; вместо работ, портрета и текстов о себе пока заглушки.
Домен knji.art куплен в sayt.uz, DNS в Cloudflare (только «DNS only»), сайт отдаёт GitHub Pages — подробности в TODO.md.
Правила дизайна и что осталось сделать — в [TODO.md](TODO.md).

## Что где лежит
| Файл / папка | Зачем |
|---|---|
| `index.html` | Главная страница (стили и скрипт внутри; пока с `noindex`) |
| `404.html` | Страница «не найдено» |
| `CNAME` | Домен `knji.art` для GitHub Pages — не удалять |
| `.nojekyll` | GitHub отдаёт файлы как есть, без обработки Jekyll |
| `robots.txt`, `sitemap.xml` | Для поисковиков |
| `favicon.svg` | Иконка — строчная «k» в стиле сайта (Helvetica/Arial, на бумажном фоне) |
| `tools/site_check.py` | Ежедневная проверка живого сайта |
| `.github/workflows/site-check.yml` | Запуск проверки в GitHub Actions |
| `fonts/` | Fragment Mono (OFL) и заметка про Helvetica — см. `fonts/README.txt` |
| `media/` | `og-cover.png` — картинка превью для соцсетей/мессенджеров; дальше появятся рендеры, видео |

## Ежедневная проверка сайта
Каждый день в 08:17 по Ташкенту GitHub будет запускать `tools/site_check.py`
(вкладка Actions → «Site check»). Скрипт проверяет, что:
- knji.art и www.knji.art ведут на GitHub Pages;
- http:// переводит на https://;
- сертификат HTTPS действителен ещё минимум 14 дней;
- страницы на живом сайте байт в байт совпадают с файлами в репозитории.

Если что-то не так, проверка падает и GitHub присылает письмо владельцу аккаунта.
Запустить вручную: Actions → Site check → Run workflow. Локально: `python3 tools/site_check.py`.

## Языки
Пока один язык. Если сайт будет на нескольких языках, как tas3d (основная страница + `en/`, `uz/`),
переносим из tas3d-site скрипт `tools/build_lang.py` и добавляем страницы в `PAGES` в `tools/site_check.py`.

## Разделы
Works, Services, Experience, Talks, About (почта — внутри About, в самом низу листа), под ними блок Elsewhere со ссылками на каналы.

## Превью ссылки (Open Graph)
`index.html` содержит og:/twitter: мета-теги и картинку `media/og-cover.png` (1200×630) —
так ссылка на knji.art выглядит при отправке в Telegram, WhatsApp, Slack и т.п.
Картинка сгенерирована в том же стиле, что и сайт (знак knji, бумага, зерно).

## Ссылки
- Почта: ikenji.cg@gmail.com
- Telegram: https://t.me/KNJIPODCAST
- Instagram: https://www.instagram.com/knji.knji/
- Подкаст (Talks), YouTube: https://www.youtube.com/@KNJIPODCAST/videos
