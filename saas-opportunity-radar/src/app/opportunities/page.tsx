import { db } from '@/db/client'
import { opportunities, incumbents, opportunitySignals, signals } from '@/db/schema'
import { eq, desc, count, and, inArray, sql, ilike } from 'drizzle-orm'
import Link from 'next/link'

interface PageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

async function getOpportunities(searchParams: { [key: string]: string | string[] | undefined }) {
  const page = parseInt(searchParams.page as string) || 1
  const limit = 20
  const offset = (page - 1) * limit
  const sort = searchParams.sort as string || 'v2Score'
  const order = searchParams.order as string || 'desc'
  const status = searchParams.status as string || 'new'
  const frictionType = searchParams.frictionType as string
  const label = searchParams.label as string
  const search = searchParams.search as string

  let whereConditions = [eq(opportunities.status, status)]

  if (frictionType) whereConditions.push(eq(opportunities.frictionType, frictionType))
  if (label) whereConditions.push(sql`${label} = ANY(${opportunities.labels})`)
  if (search) whereConditions.push(ilike(opportunities.title, `%${search}%`))

  const orderColumn = sort === 'v1Score' ? opportunities.v1Score : 
                      sort === 'title' ? opportunities.title :
                      sort === 'createdAt' ? opportunities.createdAt :
                      opportunities.latestV2Score
  const orderFn = order === 'asc' ? sql`${orderColumn} ASC NULLS LAST` : sql`${orderColumn} DESC NULLS LAST`

  const [results, totalCount] = await Promise.all([
    db.select().from(opportunities)
      .where(and(...whereConditions))
      .orderBy(orderFn)
      .limit(limit)
      .offset(offset),
    db.select({ count: count() }).from(opportunities).where(and(...whereConditions))
  ])

  // Get signal counts for each opportunity
  const oppIds = results.map(o => o.id)
  let signalCounts: Record<string, number> = {}
  if (oppIds.length > 0) {
    const counts = await db.select({
      opportunityId: opportunitySignals.opportunityId,
      count: count()
    })
    .from(opportunitySignals)
    .where(inArray(opportunitySignals.opportunityId, oppIds))
    .groupBy(opportunitySignals.opportunityId)
    
    signalCounts = Object.fromEntries(counts.map(c => [c.opportunityId, c.count]))
  }

  // Get incumbents for filter
  const allIncumbents = await db.select({ id: incumbents.id, name: incumbents.name, slug: incumbents.slug })
    .from(incumbents)
    .where(eq(incumbents.isActive, true))

  return {
    opportunities: results.map(o => ({ ...o, signalCount: signalCounts[o.id] || 0 })),
    total: totalCount[0]?.count || 0,
    page,
    totalPages: Math.ceil((totalCount[0]?.count || 0) / limit),
    allIncumbents,
  }
}

function getScoreColor(score: number | null) {
  if (score === null) return 'text-slate-400'
  if (score >= 0.7) return 'text-green-600 dark:text-green-400'
  if (score >= 0.4) return 'text-yellow-600 dark:text-yellow-400'
  return 'text-red-600 dark:text-red-400'
}

export default async function OpportunitiesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const data = await getOpportunities(params)

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-8">
              <Link href="/" className="text-xl font-bold text-slate-900 dark:text-white">
                SaaS Opportunity Radar
              </Link>
              <nav className="hidden md:flex items-center gap-6">
                <Link href="/" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Overview</Link>
                <Link href="/opportunities" className="text-blue-600 dark:text-blue-400 font-medium">Opportunities</Link>
                <Link href="/incumbents" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Incumbents</Link>
                <Link href="/runs" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Run Logs</Link>
                <Link href="/settings" className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium">Settings</Link>
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Opportunities</h1>
          <span className="text-sm text-slate-500 dark:text-slate-400">{data.total} total</span>
        </div>

        {/* Filters */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 mb-6">
          <form className="flex flex-wrap gap-4 items-end" method="GET">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Search</label>
              <input
                type="text"
                name="search"
                value={params.search || ''}
                placeholder="Search titles..."
                className="w-full px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Status</label>
              <select name="status" className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none">
                <option value="new">New</option>
                <option value="triaged">Triaged</option>
                <option value="validating">Validating</option>
                <option value="planned">Planned</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Friction Type</label>
              <select name="frictionType" className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none">
                <option value="">All</option>
                <option value="switching_cost">Switching Cost</option>
                <option value="missing_feature">Missing Feature</option>
                <option value="pricing">Pricing</option>
                <option value="workflow">Workflow</option>
                <option value="integration">Integration</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Sort By</label>
              <select name="sort" className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none">
                <option value="v2Score">V2 Score</option>
                <option value="v1Score">V1 Score</option>
                <option value="title">Title</option>
                <option value="createdAt">Date Added</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Order</label>
              <select name="order" className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none">
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </select>
            </div>
          </form>
        </div>

        {/* Opportunities List */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          {data.opportunities.length > 0 ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-700">
              {data.opportunities.map((opp) => (
                <Link
                  key={opp.id}
                  href={`/opportunities/${opp.id}`}
                  className="flex items-center justify-between p-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                      <h3 className="font-medium text-slate-900 dark:text-white truncate">{opp.title}</h3>
                      <span className={`px-2 py-0.5 text-xs rounded-full ${getScoreColor(opp.latestV2Score ?? 0)} font-medium`}>
                        {((opp.latestV2Score ?? 0) * 100).toFixed(0)}
                      </span>
                      {opp.v1Score && (
                        <span className="px-2 py-0.5 text-xs rounded-full text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700">
                          V1: {(opp.v1Score * 100).toFixed(0)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 truncate">{opp.problemSummary}</p>
                    <div className="flex items-center gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded capitalize">{opp.frictionType.replace('_', ' ')}</span>
                      <span>•</span>
                      <span>{opp.signalCount} signals</span>
                      {(opp.labels ?? []).length > 0 && (
                        <>
                          <span>•</span>
                          <span className="flex items-center gap-1">
                            {(opp.labels ?? []).slice(0, 3).map(l => (
                              <span key={l} className="px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs rounded">{l}</span>
                            ))}
                            {(opp.labels ?? []).length > 3 && <span className="text-slate-400">+{(opp.labels ?? []).length - 3}</span>}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-right ml-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400">V2 Score</div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center">
              <p className="text-slate-500 dark:text-slate-400 mb-4">No opportunities found matching your filters.</p>
            </div>
          )}
        </div>

        {/* Pagination */}
        {data.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 mt-6">
            {data.page > 1 && (
              <a href={`?${new URLSearchParams({ ...params, page: String(data.page - 1) })}`} className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700">Previous</a>
            )}
            <span className="px-4 py-2 text-slate-600 dark:text-slate-400">Page {data.page} of {data.totalPages}</span>
            {data.page < data.totalPages && (
              <a href={`?${new URLSearchParams({ ...params, page: String(data.page + 1) })}`} className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700">Next</a>
            )}
          </div>
        )}
      </main>
    </div>
  )
}