// The platform with its libraries: the sources studied one by one and the classes that come ready-made are offered
// (nothing of them is in the database until an administrator brings it in). Started like the platform alone.
import {install} from '../platform/application';import {sourceLibrary} from '../sources/index';import {classLibrary} from '../classes/index';
install({sources:sourceLibrary(),packs:classLibrary()});
await import('../platform/bin/serve');
