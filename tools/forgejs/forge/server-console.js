'use strict';
class ConsoleCommandCompleter {
  constructor(server,log=console){if(!server)throw new TypeError('server');this.server=server;this.log=log;}
  async complete(line,candidates=[]){
    const prefix=line.startsWith('/'),input=prefix?line:'/'+line;
    try{
      const server=this.server;
      const results=await server.callFromMainThread(()=>server.getTabCompletions(server,input,server.getPosition(),false));
      for(const value of results)if(value)candidates.push(prefix||!value.startsWith('/')?value:value.slice(1));
    }catch(error){this.log.error('Failed to tab complete',error);}
    return candidates;
  }
}
class TerminalConsoleAppender {
  constructor({terminal=null,stdout,layout,ansiOverride=null}){Object.assign(this,{terminal,stdout,layout,ansiOverride,reader:null});}
  getTerminal(){return this.terminal;}
  getReader(){return this.reader;}
  setReader(reader){this.reader=reader;}
  isAnsiSupported(){return this.ansiOverride??!!this.terminal;}
  append(event){
    const message=this.layout(event);
    if(!this.terminal){this.stdout.write(message);return;}
    const writer=this.terminal.writer();
    if(this.reader)this.reader.callWidget('clear');
    writer.write(message);
    if(this.reader){this.reader.callWidget('redraw-line');this.reader.callWidget('redisplay');}
    writer.flush();
  }
  async close(){const terminal=this.terminal;this.terminal=null;this.reader=null;await terminal?.close();}
}
async function handleCommands(server,appender,createReader){
  const terminal=appender.getTerminal();if(!terminal)return false;
  const reader=createReader({terminal,appName:'Forge',disableEventExpansion:true,insertTab:false,completer:new ConsoleCommandCompleter(server)});
  appender.setReader(reader);
  try{
    while(!server.isServerStopped()&&server.isServerRunning()){
      let line;
      try{line=await reader.readLine('> ');}catch(e){if(e?.name==='EndOfFileException')continue;throw e;}
      if(line==null)break;
      const command=line.trim();if(command)server.addPendingCommand(command,server);
    }
  }catch(e){if(e?.name==='UserInterruptException')server.initiateShutdown();else throw e;}
  finally{appender.setReader(null);}
  return true;
}
module.exports={ConsoleCommandCompleter,TerminalConsoleAppender,handleCommands};
