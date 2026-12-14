// Настройки подключения к Supabase (Project Settings → API).
// Оба значения публичные по своей природе: данные защищены паролем и правилами доступа в базе
// (schema.sql), а не тем, что ключ скрыт. Секретный ключ service_role сюда НЕ вставлять.
window.KNJI_APPS = {
  supabaseUrl: 'https://vsdizeufheigjegmdlyg.supabase.co',
  supabaseAnonKey: 'sb_publishable_qqjrbMu_FTBd-Q3f9aQo6w_4WTAkdCR', // publishable
  // true — студия открыта без пароля и имени (правила базы: open.sql). false — вход по паролю команды.
  open: true,

  teamEmail: 'team@knji.art', // общий аккаунт команды; тот же адрес, что в schema.sql

  // Только для пробного режима без Supabase (данные в браузере): отпечаток пароля, не сам пароль.
  localPassword: { salt: 'knYsaAc8WVlKfFKOXUtQcg==', hash: '7LxLljWDABae5Yve/sQL0FDAidre/lil15AckHyOzoU=', iterations: 210000 }
};
