// Configuración de Firebase (consola de Firebase > Configuración del proyecto > Tus apps).
// No es secreta: la seguridad la ponen las reglas de firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyDDJhvLSIlAlitV6ZZz80wV_Fh-_5Hb7vo',
  authDomain: 'concurso-tapas-2026.firebaseapp.com',
  projectId: 'concurso-tapas-2026',
  storageBucket: 'concurso-tapas-2026.firebasestorage.app',
  messagingSenderId: '575041680687',
  appId: '1:575041680687:web:95cb9b86831afef1e91dda',
};

// El correo de Google del administrador. Tiene que coincidir con el de firestore.rules.
export const ADMIN_EMAIL = 'gongorabada@gmail.com';
