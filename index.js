import {AppRegistry, Image} from 'react-native';
import {PluginManager} from 'sn-plugin-lib';
import App from './App';
import {name as appName} from './app.json';

AppRegistry.registerComponent(appName, () => App);

PluginManager.init();

// Lasso toolbar button (type 2), shown only when the selection has handwriting.
PluginManager.registerButton(2, ['NOTE'], {
  id: 300,
  name: 'Chords',
  icon: Image.resolveAssetSource(require('./assets/icon.png')).uri,
  editDataTypes: [0],
  showType: 1,
});
