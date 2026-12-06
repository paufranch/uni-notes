export default function GraphicsWidget({ title, hint, code = '', children })
{
    return (<div className="shader-window">
              <div className="shader-window_toolbar">
                  <text className="proto-style">{title}</text>
                  <span className="proto-style">{hint}</span>
              </div>
  
              <div className="shader-window_body" style={{ '--shader-height': '350px' }}>
                  <div className="shader-window_viewport" style={{ height: 350 }}>
                      {children}
                  </div>
                  <aside className="shader-code-panel" aria-label="Código fuente">
                      <div className="shader-code-tabs" role="tablist" aria-label="Selector de codigo">
                        <button type="button" role="tab" aria-selected={true} onClick={() => {}}>
                            Code
                        </button>
                    </div>
                      <pre className="shader-code">
                          <code>{code}</code>
                      </pre>
                  </aside>
              </div>
          </div>);
}