import {AppRegistry, Image} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import App from './App';
import {name as appName} from './app.json';

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();

const icon = Image.resolveAssetSource(require('./assets/icon.png')).uri;
// Lasso toolbar buttons (type 2), shown only when the selection has handwriting. App.tsx tells
// them apart by their id.
PluginManager.registerButton(2, ['NOTE'], {
  id: 300,
  name: 'Chords',
  icon,
  editDataTypes: [0],
  showType: 1,
});
PluginManager.registerButton(2, ['NOTE'], {
  id: 301,
  name: 'Lyrics',
  icon,
  editDataTypes: [0],
  showType: 1,
});
// A button in the toolbar of the note (type 1), which needs no selection.
PluginManager.registerButton(1, ['NOTE'], {
  id: 303,
  name: 'Sequences',
  icon,
  showType: 1,
});
