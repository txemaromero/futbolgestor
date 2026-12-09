import { registerRootComponent } from 'expo';

import App from './src/App';
import { configurarPrimerPlano, registrarTareaAcciones } from './src/services/push.service';

// Push (§12, ADR-0062): cómo se muestran con la app abierta y la tarea que atiende las acciones
// rápidas con la app cerrada (Android). Van a nivel de módulo, antes de montar la app.
configurarPrimerPlano();
registrarTareaAcciones();

// registerRootComponent llama a AppRegistry.registerComponent('main', () => App)
// y prepara el entorno tanto en Expo Go como en un build nativo.
registerRootComponent(App);
