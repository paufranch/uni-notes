export default function GraphicsWidget({ title, hint, code, children })
{
    return (<div className="shader-window">
              <div className="shader-window_toolbar">
                  <text className="proto-style">{title}</text>
                  <span className="proto-style">{hint}</span>
              </div>
  
              <div className="shader-window_body" style={{ '--shader-height': 350 }}>
                  <div className="shader-window_viewport" style={{ height: 350 }}>
                      {children}
                  </div>
              </div>
          </div>);
}