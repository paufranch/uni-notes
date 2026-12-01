function DFSr(u, G, l, v)
{
    
}

function ordenacionTopologicaDFS(s, G)
{

}

export function* maxDAG({ s, G })
{
    const n = G.length;
    if(s >= n)
        throw new Error('El nodo s no esta en G');

    let D = Array.from({ length: n }).fill(0);
    let S = Array.from({ length: n }).fill(null);

    O = ordenacionTopologicaDFS(S, G);

    for(let u = 0; u < O.length; u++)
    {
        for(const e of G[u])
        {
            if(D[u] + e.w > D[e.v])
            {
                D[e.v] = D[u] + e.w;
                S[e.v] = u;
            }
        }
    }
}