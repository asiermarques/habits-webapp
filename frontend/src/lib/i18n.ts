import type { LocaleCode } from '@habitsapp/shared';
import { setActiveLocale as setLocaleTag } from './locale';

// Pragmatic flat-key translation mechanism. The `key` parameter of `t()` is
// typed against the English dictionary so missing keys surface as TypeScript errors.

const en = {
  // App shell
  'app.title': 'Habits',

  // Header
  'header.backToHome': 'Back to home',
  'header.logEntry': 'Log entry',
  'header.metrics': 'Metrics',
  'header.settings': 'Settings',

  // Home
  'home.greeting': 'Hello,',
  'home.empty': 'A quiet ledger of small acts.',
  'home.subtitle': 'Mark what you did. Not what you should have done.',
  'home.thisWeek': 'this week',
  'home.recentEntries': 'recent entries',
  'home.filter.all': 'All habits',
  'home.filter.aria': 'Filter by habit',

  // Not found (404)
  'notFound.eyebrow': 'off the path',
  'notFound.title': 'Nothing here.',
  'notFound.subtitle': "This page doesn't exist — or never did. Let's get back to what you're tracking.",
  'notFound.back': 'Back home',

  // Common actions
  'action.cancel': 'Cancel',
  'action.delete': 'Delete',
  'action.save': 'Save changes',
  'action.add': 'Add',
  'action.loading': 'Loading…',
  'action.cantUndo': 'This action cannot be undone.',

  // Metrics page
  'metrics.eyebrow': 'the long view',
  'metrics.title': 'Metrics',
  'metrics.subtitle': 'Patterns emerge slowly. Read them without judgement.',
  'metrics.byHabit': 'By habit',
  'metrics.byHabit.eyebrow': 'last 3 months',
  'metrics.heatmaps': 'Heatmaps',
  'metrics.heatmaps.eyebrow': 'last 6 months',
  'metrics.loading': 'Loading…',
  'metrics.noEntriesWeek': 'No entries this week.',
  'metrics.noEntriesMonths': 'No entries in the last 3 months.',
  'metrics.noHabits': 'No habits configured yet.',
  'metrics.unknown': 'Unknown',
  'metrics.entries': 'ENTRIES',

  // Summary cards
  'summary.eyebrow': 'last 30 days',
  'summary.mostLogged': 'Most logged',
  'summary.leastLogged': 'Least logged',
  'summary.badHabitCost': 'Bad habit total cost',
  'summary.activeHabits': 'Active habits',
  'summary.of': 'of',
  'summary.reps': 'reps',

  // Units (used in entry summaries)
  'unit.min': 'min',
  'unit.km': 'km',
  'unit.kg': 'kg',
  'unit.reps': 'reps',
  'unit.words': 'words',
  'unit.cost': 'cost',
  'unit.separator': ' · ',

  // Entries list
  'entries.noUser': 'Add a user in Settings to start logging.',
  'entries.empty': 'No entries yet. Tap "Log" above to add your first.',
  'entries.seeMore': 'See more →',
  'entries.unknownHabit': 'Unknown habit',
  'entries.deleteTitle': 'Delete this entry?',
  'entries.editAria': 'Edit entry',
  'entries.deleteAria': 'Delete entry',

  // Log / Edit entry dialog
  'logEntry.titleEdit': 'Edit entry',
  'logEntry.titleNew': 'Log entry',
  'logEntry.descriptionEdit': 'Update the details of this habit entry.',
  'logEntry.descriptionNew': 'Record a new entry for one of your habits.',

  // Entry form
  'entryForm.noHabits': 'No habit definitions yet. Add one in Settings before logging.',
  'entryForm.habit': 'Habit',
  'entryForm.date': 'Date',
  'entryForm.duration': 'Duration (min)',
  'entryForm.distance': 'Distance (km)',
  'entryForm.weight': 'Weight (kg)',
  'entryForm.repetitions': 'Repetitions',
  'entryForm.notes': 'Notes',
  'entryForm.words': 'Words',
  'entryForm.time': 'Time (min)',
  'entryForm.costSpent': 'Cost spent',
  'entryForm.submit': 'Log entry',

  // Your data section
  'data.title': 'Your data',
  'data.eyebrow': 'export & backup',

  // Export section
  'export.title': 'Export CSV',
  'export.description': 'Download entries as a spreadsheet for analysis. Not a backup — habit definitions are not included and the file cannot be re-imported.',
  'export.from': 'From',
  'export.to': 'To',
  'export.exporting': 'Exporting…',
  'export.export': 'Export',
  'export.error': 'Request failed:',
  'backup.title': 'Backup & restore',
  'backup.description':
    'Download all of this user’s habits and entries as a JSON file, or restore from one. Importing adds anything missing and skips duplicates.',
  'backup.export': 'Export backup',
  'backup.exporting': 'Exporting…',
  'backup.import': 'Import backup',
  'backup.importing': 'Importing…',
  'backup.invalidFile': 'That file isn’t a valid backup.',
  'backup.imported': 'Imported {habits} habits and {entries} entries ({skipped} skipped).',

  // Settings
  'settings.title': 'Settings',
  'settings.eyebrow': 'arrangements',
  'settings.users.title': 'Users',
  'settings.users.description': 'Names that can log habits. The default user is pre-selected when logging.',
  'settings.users.placeholder': 'New user name',
  'settings.users.loading': 'Loading…',
  'settings.users.empty': 'No users yet. Add one above to get started.',
  'settings.users.default': 'Default',
  'settings.users.setDefaultPrefix': 'Set',
  'settings.users.setDefaultSuffix': 'as default',
  'settings.users.rename': 'Rename',
  'settings.habits.edit': 'Edit',
  'settings.users.saveName': 'Save name',
  'settings.users.cancelRename': 'Cancel rename',
  'settings.habits.title': 'Habit Definitions',
  'settings.habits.perUser': 'Habits for',
  'settings.habits.perUserSuffix': 'Each user has their own list.',
  'settings.habits.noUser': 'Add a user above to start defining habits.',
  'settings.habits.loading': 'Loading…',
  'settings.habits.empty': 'No habits yet.',
  'settings.habits.new': 'New',
  'settings.habits.negative': 'negative',
  'settings.habits.editTitle': 'Edit habit',
  'settings.habits.newTitle': 'New habit',
  'settings.habits.editDescription': 'Update the habit name, type, color, or whether it is positive.',
  'settings.habits.newDescription': 'Add a new habit for',
  'settings.habits.addSubmit': 'Add habit',
  'settings.habits.deleteTitle': 'Delete {name}?',
  'settings.habits.deleteBlocked': 'This habit has logged entries and cannot be deleted.',
  'rewards.home.eyebrow': 'rewards',
  'rewards.progress': '{name} · {pot} of {price}',
  'rewards.firstWeekMinimum': 'Minimum this first week: {days}',
  'rewards.pendingHint': 'Includes changes not synced yet',
  'rewards.pendingToMove': 'Pending to move: {amount}',
  'rewards.transferred': 'Transferred: {amount}',
  'rewards.prompt.week': 'Week of {date}',
  'rewards.prompt.mark': 'Mark as transferred',
  'rewards.prompt.mark.aria': 'Mark as transferred, week of {date}',
  'rewards.edit.aria': 'Edit reward {name}',
  'rewards.edit.title': 'Edit reward',
  'rewards.edit.description': 'A new per-day amount applies to weeks that have not settled yet. A price at or below what you have earned achieves the reward.',
  'rewards.edit.submit': 'Save reward',
  'rewards.abandon': 'Abandon reward',
  'rewards.abandon.title': 'Abandon {name}?',
  'rewards.abandon.description': 'It stays in your reward history with what it had reached, and this habit can take a new reward.',
  'rewards.abandon.confirm': 'Yes, abandon',
  'rewards.history.abandoned': 'Abandoned',
  'rewards.history.title': 'Reward history',
  'rewards.history.achieved': 'Achieved',
  'rewards.settlesMonday': 'Weeks settle on Monday, not Sunday night.',
  'rewards.add.aria': 'Add reward to {habit}',
  'rewards.new.title': 'New reward',
  'rewards.new.description': 'What are you doing {habit} for?',
  'rewards.form.name': 'Name',
  'rewards.form.namePlaceholder': 'New trainers',
  'rewards.form.price': 'Price',
  'rewards.form.tariff': 'Per day',
  'rewards.form.help': 'Each complete day adds the per-day amount to the reward. Weeks settle on Monday.',
  'rewards.form.submit': 'Create reward',
  'settings.currency.title': 'Currency',
  'settings.currency.description': 'Used for displaying the "Cost spent" amount on bad habits. Shared across all users.',
  'settings.currency.label': 'Currency code',
  'settings.gate.title': 'Session',
  'settings.gate.description': 'Lock this instance again on this device.',
  'settings.gate.logout': 'Log out',
  'settings.gate.logoutConfirmTitle': 'Log out?',
  'settings.gate.logoutConfirmDescription':
    "You'll need the instance password to unlock the app again on this device.",
  'settings.locale.title': 'Language',
  'settings.locale.description': 'Language and date formatting used across the app.',
  'settings.locale.label': 'Language',
  'settings.locale.en': 'English',
  'settings.locale.es': 'Spanish',

  // Habit types
  'habitType.workout': 'Workout',
  'habitType.writing': 'Writing',
  'habitType.custom': 'Custom',

  // Habit form
  'habitForm.name': 'Name',
  'habitForm.namePlaceholder': 'e.g. Running',
  'habitForm.type': 'Type',
  'habitForm.typeLocked': 'Type is locked because entries already exist for this habit.',
  'habitForm.positive': 'Positive habit',
  'habitForm.positiveHelp': 'Off = something you want less of (e.g. fast food).',
  'habitForm.color': 'Color',

  // User switcher
  'userSwitcher.aria': 'Switch user',

  // Instance password gate
  'gate.eyebrow': 'private instance',
  'gate.subtitle': 'This instance is private. Enter the password to continue.',
  'gate.password': 'Password',
  'gate.submit': 'Unlock',
  'gate.error': 'Incorrect password. Try again.',

  // PWA update prompt
  'pwa.updateAvailable': 'A new version is available.',
  'pwa.refresh': 'Refresh',

  // PWA install affordance
  'pwa.install.title': 'Install Habits',
  'pwa.install.description': 'Add it to your home screen for a calmer, full-screen practice that opens offline.',
  'pwa.install.action': 'Install',
  'pwa.install.dismiss': 'Not now',
  'pwa.install.close': 'Dismiss install prompt',
  'pwa.install.iosTitle': 'Add to Home Screen',
  'pwa.install.iosDescription': 'Tap the Share button below, then choose “Add to Home Screen”.',

  // Pending changes indicator (header)
  'pendingChanges.one': '{count} change pending',
  'pendingChanges.other': '{count} changes pending',
  'pendingChanges.failing': "Sync failing — couldn't reach the server",
  'pendingChanges.retry': 'Retry',

  // Errors
  'error.offline': "You're offline — changes can't be saved right now.",

  // Sync (offline drain)
  'sync.rejected': "{entry} couldn't be saved and was discarded: {reason}",
  'sync.entryFallback': 'Entry',
  'sync.recreated': '{habit} ({date}) was recreated: it had been deleted elsewhere while your edit was offline.',
  'sync.vanishedEntryReason': 'its entry no longer exists and this device can\'t recreate it',

  // Discard pending changes (Settings > Your data)
  'data.discardPending.title': 'Discard pending changes',
  'data.discardPending.description':
    "Permanently clear every change waiting to sync. Use this if changes are stuck and won't go through.",
  'data.discardPending.button.one': 'Discard {count} pending change',
  'data.discardPending.button.other': 'Discard {count} pending changes',
  'data.discardPending.confirmTitle': 'Discard all pending changes?',
  'data.discardPending.confirmDescription':
    'This permanently destroys every unsynced change on this device. They were never saved to the server and cannot be recovered.',
  'data.discardPending.confirmAction': 'Discard all pending changes',
  'data.discardPending.success': 'Pending changes discarded.',
} as const;

const es: Record<keyof typeof en, string> = {
  'app.title': 'Hábitos',

  'header.backToHome': 'Volver al inicio',
  'header.logEntry': 'Registrar entrada',
  'header.metrics': 'Métricas',
  'header.settings': 'Ajustes',

  'home.greeting': 'Hola,',
  'home.empty': 'Un registro tranquilo de pequeños actos.',
  'home.subtitle': 'Anota lo que hiciste. No lo que deberías haber hecho.',
  'home.thisWeek': 'esta semana',
  'home.recentEntries': 'entradas recientes',
  'home.filter.all': 'Todos los hábitos',
  'home.filter.aria': 'Filtrar por hábito',

  'notFound.eyebrow': 'fuera de ruta',
  'notFound.title': 'Aquí no hay nada.',
  'notFound.subtitle': 'Esta página no existe — o nunca existió. Volvamos a lo que registras.',
  'notFound.back': 'Volver al inicio',

  'action.cancel': 'Cancelar',
  'action.delete': 'Eliminar',
  'action.save': 'Guardar cambios',
  'action.add': 'Añadir',
  'action.loading': 'Cargando…',
  'action.cantUndo': 'Esta acción no se puede deshacer.',

  'metrics.eyebrow': 'la mirada larga',
  'metrics.title': 'Métricas',
  'metrics.subtitle': 'Los patrones surgen despacio. Léelos sin juzgar.',
  'metrics.byHabit': 'Por hábito',
  'metrics.byHabit.eyebrow': 'últimos 3 meses',
  'metrics.heatmaps': 'Mapas de calor',
  'metrics.heatmaps.eyebrow': 'últimos 6 meses',
  'metrics.loading': 'Cargando…',
  'metrics.noEntriesWeek': 'Sin entradas esta semana.',
  'metrics.noEntriesMonths': 'Sin entradas en los últimos 3 meses.',
  'metrics.noHabits': 'Aún no hay hábitos configurados.',
  'metrics.unknown': 'Desconocido',
  'metrics.entries': 'ENTRADAS',

  'summary.eyebrow': 'últimos 30 días',
  'summary.mostLogged': 'Más registrado',
  'summary.leastLogged': 'Menos registrado',
  'summary.badHabitCost': 'Coste total de malos hábitos',
  'summary.activeHabits': 'Hábitos activos',
  'summary.of': 'de',
  'summary.reps': 'rep.',

  'unit.min': 'min',
  'unit.km': 'km',
  'unit.kg': 'kg',
  'unit.reps': 'rep.',
  'unit.words': 'palabras',
  'unit.cost': 'coste',
  'unit.separator': ' · ',

  'entries.noUser': 'Añade un usuario en Ajustes para empezar a registrar.',
  'entries.empty': 'Sin entradas aún. Pulsa "Registrar" para añadir la primera.',
  'entries.seeMore': 'Ver más →',
  'entries.unknownHabit': 'Hábito desconocido',
  'entries.deleteTitle': '¿Eliminar esta entrada?',
  'entries.editAria': 'Editar entrada',
  'entries.deleteAria': 'Eliminar entrada',

  'logEntry.titleEdit': 'Editar entrada',
  'logEntry.titleNew': 'Registrar entrada',
  'logEntry.descriptionEdit': 'Actualiza los detalles de esta entrada.',
  'logEntry.descriptionNew': 'Registra una nueva entrada para uno de tus hábitos.',

  'entryForm.noHabits': 'Aún no hay hábitos. Añade uno en Ajustes antes de registrar.',
  'entryForm.habit': 'Hábito',
  'entryForm.date': 'Fecha',
  'entryForm.duration': 'Duración (min)',
  'entryForm.distance': 'Distancia (km)',
  'entryForm.weight': 'Peso (kg)',
  'entryForm.repetitions': 'Repeticiones',
  'entryForm.notes': 'Notas',
  'entryForm.words': 'Palabras',
  'entryForm.time': 'Tiempo (min)',
  'entryForm.costSpent': 'Coste',
  'entryForm.submit': 'Registrar entrada',

  'data.title': 'Tus datos',
  'data.eyebrow': 'exportar y copia',

  'export.title': 'Exportar CSV',
  'export.description': 'Descarga las entradas como hoja de cálculo para análisis. No es una copia de seguridad — las definiciones de hábitos no se incluyen y el archivo no se puede reimportar.',
  'export.from': 'Desde',
  'export.to': 'Hasta',
  'export.exporting': 'Exportando…',
  'export.export': 'Exportar',
  'export.error': 'La solicitud falló:',
  'backup.title': 'Copia de seguridad',
  'backup.description':
    'Descarga todos los hábitos y entradas de este usuario como un archivo JSON, o restaura desde uno. La importación añade lo que falte y omite duplicados.',
  'backup.export': 'Exportar copia',
  'backup.exporting': 'Exportando…',
  'backup.import': 'Importar copia',
  'backup.importing': 'Importando…',
  'backup.invalidFile': 'Ese archivo no es una copia válida.',
  'backup.imported': 'Importados {habits} hábitos y {entries} entradas ({skipped} omitidas).',

  'settings.title': 'Ajustes',
  'settings.eyebrow': 'preferencias',
  'settings.users.title': 'Usuarios',
  'settings.users.description': 'Nombres que pueden registrar hábitos. El usuario por defecto se preselecciona al registrar.',
  'settings.users.placeholder': 'Nombre del nuevo usuario',
  'settings.users.loading': 'Cargando…',
  'settings.users.empty': 'Sin usuarios aún. Añade uno arriba para empezar.',
  'settings.users.default': 'Por defecto',
  'settings.users.setDefaultPrefix': 'Establecer',
  'settings.users.setDefaultSuffix': 'como predeterminado',
  'settings.users.rename': 'Renombrar',
  'settings.habits.edit': 'Editar',
  'settings.users.saveName': 'Guardar nombre',
  'settings.users.cancelRename': 'Cancelar renombre',
  'settings.habits.title': 'Definiciones de hábitos',
  'settings.habits.perUser': 'Hábitos de',
  'settings.habits.perUserSuffix': 'Cada usuario tiene su propia lista.',
  'settings.habits.noUser': 'Añade un usuario arriba para empezar a definir hábitos.',
  'settings.habits.loading': 'Cargando…',
  'settings.habits.empty': 'Aún no hay hábitos.',
  'settings.habits.new': 'Nuevo',
  'settings.habits.negative': 'negativo',
  'settings.habits.editTitle': 'Editar hábito',
  'settings.habits.newTitle': 'Nuevo hábito',
  'settings.habits.editDescription': 'Actualiza el nombre, tipo, color o dirección del hábito.',
  'settings.habits.newDescription': 'Añadir un nuevo hábito para',
  'settings.habits.addSubmit': 'Añadir hábito',
  'settings.habits.deleteTitle': '¿Eliminar {name}?',
  'settings.habits.deleteBlocked': 'Este hábito tiene entradas registradas y no puede eliminarse.',
  'rewards.home.eyebrow': 'recompensas',
  'rewards.progress': '{name} · {pot} de {price}',
  'rewards.firstWeekMinimum': 'Mínimo esta primera semana: {days}',
  'rewards.pendingHint': 'Incluye cambios aún sin sincronizar',
  'rewards.pendingToMove': 'Pendiente de mover: {amount}',
  'rewards.transferred': 'Transferido: {amount}',
  'rewards.prompt.week': 'Semana del {date}',
  'rewards.prompt.mark': 'Marcar como transferido',
  'rewards.prompt.mark.aria': 'Marcar como transferido, semana del {date}',
  'rewards.edit.aria': 'Editar recompensa {name}',
  'rewards.edit.title': 'Editar recompensa',
  'rewards.edit.description': 'Una nueva cantidad por día se aplica a las semanas que aún no se han liquidado. Un precio igual o inferior a lo ganado consigue la recompensa.',
  'rewards.edit.submit': 'Guardar recompensa',
  'rewards.abandon': 'Abandonar recompensa',
  'rewards.abandon.title': '¿Abandonar {name}?',
  'rewards.abandon.description': 'Se queda en tu historial de recompensas con lo que había alcanzado, y este hábito puede tener una recompensa nueva.',
  'rewards.abandon.confirm': 'Sí, abandonar',
  'rewards.history.abandoned': 'Abandonada',
  'rewards.history.title': 'Historial de recompensas',
  'rewards.history.achieved': 'Conseguida',
  'rewards.settlesMonday': 'Las semanas se liquidan el lunes, no el domingo por la noche.',
  'rewards.add.aria': 'Añadir recompensa a {habit}',
  'rewards.new.title': 'Nueva recompensa',
  'rewards.new.description': '¿Para qué haces {habit}?',
  'rewards.form.name': 'Nombre',
  'rewards.form.namePlaceholder': 'Zapatillas nuevas',
  'rewards.form.price': 'Precio',
  'rewards.form.tariff': 'Por día',
  'rewards.form.help': 'Cada día completo suma la cantidad por día a la recompensa. Las semanas se liquidan el lunes.',
  'rewards.form.submit': 'Crear recompensa',
  'settings.currency.title': 'Moneda',
  'settings.currency.description': 'Se usa para mostrar el "Coste" de los malos hábitos. Compartido entre todos los usuarios.',
  'settings.currency.label': 'Código de moneda',
  'settings.gate.title': 'Sesión',
  'settings.gate.description': 'Vuelve a bloquear esta instancia en este dispositivo.',
  'settings.gate.logout': 'Cerrar sesión',
  'settings.gate.logoutConfirmTitle': '¿Cerrar sesión?',
  'settings.gate.logoutConfirmDescription':
    'Necesitarás la contraseña de la instancia para volver a desbloquear la app en este dispositivo.',
  'settings.locale.title': 'Idioma',
  'settings.locale.description': 'Idioma y formato de fechas usados en toda la aplicación.',
  'settings.locale.label': 'Idioma',
  'settings.locale.en': 'Inglés',
  'settings.locale.es': 'Español',

  'habitType.workout': 'Entrenamiento',
  'habitType.writing': 'Escritura',
  'habitType.custom': 'Personalizado',

  'habitForm.name': 'Nombre',
  'habitForm.namePlaceholder': 'p.ej. Correr',
  'habitForm.type': 'Tipo',
  'habitForm.typeLocked': 'El tipo está bloqueado porque ya existen entradas para este hábito.',
  'habitForm.positive': 'Hábito positivo',
  'habitForm.positiveHelp': 'Desactivado = algo que quieres hacer menos (p.ej. comida rápida).',
  'habitForm.color': 'Color',

  'userSwitcher.aria': 'Cambiar usuario',

  // Instance password gate
  'gate.eyebrow': 'instancia privada',
  'gate.subtitle': 'Esta instancia es privada. Introduce la contraseña para continuar.',
  'gate.password': 'Contraseña',
  'gate.submit': 'Desbloquear',
  'gate.error': 'Contraseña incorrecta. Inténtalo de nuevo.',

  // PWA update prompt
  'pwa.updateAvailable': 'Hay una nueva versión disponible.',
  'pwa.refresh': 'Actualizar',

  // PWA install affordance
  'pwa.install.title': 'Instalar Hábitos',
  'pwa.install.description': 'Añádela a tu pantalla de inicio para una práctica más tranquila, a pantalla completa y disponible sin conexión.',
  'pwa.install.action': 'Instalar',
  'pwa.install.dismiss': 'Ahora no',
  'pwa.install.close': 'Descartar el aviso de instalación',
  'pwa.install.iosTitle': 'Añadir a la pantalla de inicio',
  'pwa.install.iosDescription': 'Pulsa el botón Compartir de abajo y elige «Añadir a pantalla de inicio».',

  // Pending changes indicator (header)
  'pendingChanges.one': '{count} cambio pendiente',
  'pendingChanges.other': '{count} cambios pendientes',
  'pendingChanges.failing': 'Sincronización fallida: no se pudo contactar con el servidor',
  'pendingChanges.retry': 'Reintentar',

  // Errors
  'error.offline': 'Estás sin conexión: ahora mismo no se pueden guardar los cambios.',

  // Sync (offline drain)
  'sync.rejected': 'No se pudo guardar {entry} y se descartó: {reason}',
  'sync.entryFallback': 'Entrada',
  'sync.recreated': '{habit} ({date}) se recreó: se había eliminado en otro dispositivo mientras tu edición estaba sin conexión.',
  'sync.vanishedEntryReason': 'su entrada ya no existe y este dispositivo no puede recrearla',

  // Discard pending changes (Settings > Your data)
  'data.discardPending.title': 'Descartar cambios pendientes',
  'data.discardPending.description':
    'Borra permanentemente cualquier cambio a la espera de sincronizarse. Útil si los cambios se han quedado atascados y no se envían.',
  'data.discardPending.button.one': 'Descartar {count} cambio pendiente',
  'data.discardPending.button.other': 'Descartar {count} cambios pendientes',
  'data.discardPending.confirmTitle': '¿Descartar todos los cambios pendientes?',
  'data.discardPending.confirmDescription':
    'Esto destruye permanentemente todos los cambios sin sincronizar de este dispositivo. Nunca se guardaron en el servidor y no se pueden recuperar.',
  'data.discardPending.confirmAction': 'Descartar todos los cambios pendientes',
  'data.discardPending.success': 'Cambios pendientes descartados.',
};

const dictionaries: Record<LocaleCode, Record<string, string>> = { en, es };

export type TranslationKey = keyof typeof en;

let active: LocaleCode = 'en';

export function setActiveLocale(locale: LocaleCode): void {
  active = locale;
  setLocaleTag(locale);
}

export function getActiveLocale(): LocaleCode {
  return active;
}

export function t(key: TranslationKey, params?: Record<string, string>): string {
  const raw = dictionaries[active][key] ?? key;
  if (!params) return raw;
  return Object.entries(params).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), raw);
}
