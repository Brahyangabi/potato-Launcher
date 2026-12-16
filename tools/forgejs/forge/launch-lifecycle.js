'use strict';
const L='net.minecraftforge.fml.common.launcher.', A='net.minecraftforge.fml.common.asm.transformers.';
class FMLInjectionData {
  constructor(home,{major='14',minor='23',revision='5',build='2860',minecraft='1.12.2',mcp='9.42'}={}){
    Object.assign(this,{home,version:[major,minor,revision,build,minecraft,mcp].map(String),containers:[]});
  }
  data(){return [...this.version,this.home,this.containers];}
  deobfuscationDataName(){return '/deobfuscation_data-'+this.version[4]+'.lzma';}
}
class FMLLaunchHandler {
  constructor(host){this.host=host;this.side=null;this.stage='new';}
  configure(loader,tweaker,side){
    if(this.stage!=='new'||!['CLIENT','SERVER'].includes(side))throw new Error('Invalid FML launch state');
    this.stage='configuring';this.side=side;this.loader=loader;
    for(const pkg of ['net.minecraftforge.fml.relauncher.','net.minecraftforge.classloading.','org.apache.commons.','org.apache.http.','org.apache.maven.','com.google.common.','org.objectweb.asm.','LZMA.'])loader.addClassLoaderExclusion(pkg);
    for(const pkg of [A,'net.minecraftforge.fml.common.patcher.','net.minecraftforge.fml.repackage.'])loader.addTransformerExclusion(pkg);
    const home=tweaker.getGameDir();this.injection=new FMLInjectionData(home,this.host.version);
    this.host.redirectOutput?.();this.host.setupLibraries(home);this.host.handleCoremods(home,loader,tweaker);
    this.stage='configured';
  }
  appendCoreMods(){if(this.stage!=='configured')throw new Error('FML launch not configured');this.host.injectTransformers(this.loader);this.stage='injected';}
  isDeobfuscatedEnvironment(){return this.host.blackboard.get('fml.deobfuscatedEnvironment')===true;}
}
class FMLTweaker {
  constructor(host,handler=new FMLLaunchHandler(host)){Object.assign(this,{host,handler});}
  acceptOptions(args,gameDir,assetsDir,profile){
    this.gameDir=gameDir??'.';const board=this.host.blackboard;
    this.launchArgs=board.get('launchArgs')??new Map();board.set('launchArgs',this.launchArgs);
    this.standaloneArgs=[];
    let option=null;const set=(key,value)=>this.launchArgs.set(key,value);
    for(const arg of args){
      if(arg.startsWith('-')){
        if(option!=null){set(option,'');option=null;}
        const equals=arg.indexOf('=');if(equals>=0)set(arg.slice(0,equals),arg.slice(equals+1));else option=arg;
      }else if(option!=null){set(option,arg);option=null;}
      else this.standaloneArgs.push(arg);
    }
    if(option!=null)set(option,'');
    for(const [key,value] of [['--version',profile??'UnknownFMLProfile'],['--gameDir',gameDir],['--assetsDir',assetsDir]]){
      if(value!=null&&!this.launchArgs.has(key))set(key,key==='--version'?value:this.host.absolutePath?.(value)??value);
    }
    // Authentication is owned by the surrounding launcher, never by this port.
    board.set('forgeLaunchArgs',new Map(this.launchArgs));
  }
  injectIntoClassLoader(loader){this.handler.configure(loader,this,'CLIENT');this.handler.appendCoreMods();}
  getLaunchTarget(){this.launchArgs.delete('--modListFile');this.launchArgs.delete('--mods');return 'net.minecraft.client.main.Main';}
  getLaunchArguments(){const args=[...this.standaloneArgs,...[...this.launchArgs].flat()];this.launchArgs.clear();return args;}
  getGameDir(){return this.gameDir;}
  injectCascadingTweak(name){const queue=this.host.blackboard.get('TweakClasses')??[];queue.push(name);this.host.blackboard.set('TweakClasses',queue);}
}
class FMLServerTweaker extends FMLTweaker {
  acceptOptions(...args){super.acceptOptions(...args);const props=this.host.properties;if(props&&!props.has('log4j.configurationFile')){props.set('log4j.configurationFile','log4j2_server.xml');this.host.reconfigureLogging?.();}}
  getLaunchTarget(){return 'net.minecraft.server.MinecraftServer';}
  injectIntoClassLoader(loader){
    for(const pkg of ['com.mojang.util.QueueLogAppender','org.jline.','com.sun.jna.','net.minecraftforge.server.terminalconsole.'])loader.addClassLoaderExclusion(pkg);
    this.handler.configure(loader,this,'SERVER');this.handler.appendCoreMods();
  }
}
class FMLDeobfTweaker {
  constructor(host,injection){Object.assign(this,{host,injection});}
  injectIntoClassLoader(loader){
    const names=[A+'DeobfuscationTransformer',...this.host.accessTransformers(),...['ModAccessTransformer','ItemStackTransformer','ItemBlockTransformer','ItemBlockSpecialTransformer','PotionEffectTransformer'].map(n=>A+n)];
    for(const name of names)loader.registerTransformer(name);
    this.host.injectLoaderData(this.injection.data());this.host.initializeLoader();
  }
  getLaunchTarget(){throw new Error('Invalid for use as a primary tweaker');}getLaunchArguments(){return [];}
}
class FMLInjectionAndSortingTweaker {
  constructor(host){this.host=host;this.run=false;host.injectCoremodTweaks(this);}
  acceptOptions(){if(this.run)return;this.host.sortTweaks();const board=this.host.blackboard,queue=board.get('TweakClasses')??[];queue.push(L+'TerminalTweaker');board.set('TweakClasses',queue);this.run=true;}
  getLaunchTarget(){return '';}getLaunchArguments(){return [];}
}
class TerminalTweaker {
  injectIntoClassLoader(loader){loader.registerTransformer(A+'TerminalTransformer');}
  getLaunchTarget(){return null;}getLaunchArguments(){return [];}
}
function serverLaunch(args,host){
  const properties=host.properties;
  if(properties&&!properties.has('log4j.configurationFile'))properties.set('log4j.configurationFile','log4j2_server.xml');
  host.requireClass?.('net.minecraft.launchwrapper.Launch');
  host.requireClass?.('org.objectweb.asm.Type');
  return host.launch(['--tweakClass',L+'FMLServerTweaker',...args]);
}
class FMLCorePlugin {
  getASMTransformerClass(){return ['SideTransformer','EventSubscriptionTransformer','EventSubscriberTransformer','SoundEngineFixTransformer'].map(n=>A+n);}
  getAccessTransformerClass(){return A+'AccessTransformer';}
  getModContainerClass(){return 'net.minecraftforge.fml.common.FMLContainer';}
  getSetupClass(){return 'net.minecraftforge.fml.common.asm.FMLSanityChecker';}
  injectData(){} // Upstream root plugin does not consume injected data.
}
module.exports={FMLInjectionData,FMLLaunchHandler,FMLTweaker,FMLServerTweaker,FMLDeobfTweaker,FMLInjectionAndSortingTweaker,TerminalTweaker,serverLaunch,FMLCorePlugin};
