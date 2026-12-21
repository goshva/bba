import {heatZones} from './pilot-heat';
self.onmessage=event=>{
  const {store,features,deliveries,mode}=event.data;
  try{self.postMessage({model:heatZones(store,features,deliveries,mode)})}
  catch{self.postMessage({error:true})}
};
