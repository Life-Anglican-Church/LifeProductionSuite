'use strict';
// Lifecycle state is deliberately independent of Electron for regression tests.
function createGate(){
 let visible=false,armed=false,disposed=false,epoch=0;
 return {
 get visible(){return visible&&!disposed;},
 get armed(){return visible&&armed&&!disposed;},
 get epoch(){return epoch;},
 resume(){if(disposed)return; if(!visible){visible=true;armed=false;epoch++;}},
 arm(){if(disposed||!visible)throw Error('Lighting controls are not visible');armed=true;},
 disarm(){armed=false;epoch++;},
 suspend(){visible=false;armed=false;epoch++;},
 dispose(){disposed=true;visible=false;armed=false;epoch++;}
 };
}
module.exports={createGate};
