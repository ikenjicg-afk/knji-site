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
Works, Experience, Talks, About (почта — внутри About, в самом низу листа), под ними блок Elsewhere со ссылками на каналы.

## Страница Talks (`/talks/`)
Все выпуски KNJI PODCAST на отдельной странице: последний крупно, остальные по годам, обложки с YouTube
в ксерокс-фильтре (ч/б, контраст, растр). Пункт Talks в меню ведёт сюда, на главной в разделе Talks — кнопка «All episodes».
Обложки грузятся с `i.ytimg.com` (разрешено в CSP только на этой странице).
Новый выпуск: добавить строку в начало `tools/talks/episodes.json` (id видео, название, дата, длительность в секундах)
и пересобрать: `python3 tools/talks/build_podcast.py tools/talks/episodes.json talks/index.html`.

## Превью ссылки (Open Graph)
`index.html` содержит og:/twitter: мета-теги и картинку `media/og-cover.png` (1200×630) —
так ссылка на knji.art выглядит при отправке в Telegram, WhatsApp, Slack и т.п.
Картинка сгенерирована в том же стиле, что и сайт (знак knji, бумага, зерно).

## Студия (`/studio/`)
knji.art/studio — закрытое рабочее место команды для фильмов и коротких видео: сценарий, шот-лист, раскадровка, файлы.
Вход по общему паролю, данные в Supabase (проект `knji-studio`). Всё про неё — в [studio/README.md](studio/README.md).
Страница закрыта от поисковиков (`noindex` и `Disallow` в robots.txt).

## Подкаст-студия (`/podcaststudio/`)
knji.art/podcaststudio — студия для записи KNJI PODCAST вдвоём прямо в браузере: ведущий жмёт «Пригласить гостя»,
гость открывает ссылку вида `https://knji.art/podcaststudio/#room=…`. Каждый пишет свой звук и камеру у себя,
файлы гостя докачиваются ведущему; на выходе MP3 (−16 LUFS) и видео с оформлением knji talks; публикация RSS через GitHub.
Это один самодостаточный файл `podcaststudio/index.html` (PeerJS, lamejs и шрифт встроены). Связь идёт через публичный сервер 0.peerjs.com.
Страница закрыта от поисковиков (`noindex` и `Disallow` в robots.txt).

## Ссылки
- Почта: ikenji.cg@gmail.com
- Telegram: https://t.me/KNJIPODCAST
- Instagram: https://www.instagram.com/knji.knji/
- Подкаст (Talks), YouTube: https://www.youtube.com/@KNJIPODCAST/videos
