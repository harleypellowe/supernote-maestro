import {AppRegistry, Image} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import App from './App';
import {name as appName} from './app.json';

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();

const icon = Image.resolveAssetSource(require('./assets/icon.png')).uri;
// Both buttons open the same screen, which depends on what is selected and not on the button.
// In the lasso toolbar (type 2), only if the selection has handwriting.
PluginManager.registerButton(2, ['NOTE'], {
  id: 300,
  name: 'Maestro',
  icon,
  editDataTypes: [0],
  showType: 1,
});
// In the toolbar of the note (type 1). App.tsx knows this one by its id.
PluginManager.registerButton(1, ['NOTE'], {
  id: 303,
  name: 'Maestro',
  icon,
  showType: 1,
});
// Lyrics and Syllables, which earlier versions had in the lasso toolbar. If one is still there
// after an update, it also opens Maestro.
for (const id of [301, 302]) {
  PluginManager.unregisterButton(id).catch(() => {});
}
