import axios from 'axios'

const PICKING_LOCATION_ID = 'gid://shopify/Location/70063096051'

const INVENTORY_QUERY = `
  query PickListInventory($filter: String!, $locationId: ID!) {
    inventoryItems(first: 1, query: $filter) {
      nodes {
        sku
        inventoryLevel(locationId: $locationId) {
          quantities(names: ["on_hand"]) {
            name
            quantity
          }
        }
      }
    }
  }
`

async function fetchOnHandQuantity(sku) {
  try {
    const { data } = await axios.post(
      `https://${process.env.SHOPIFY_STORE_DOMAIN}/admin/api/2026-01/graphql.json`,
      {
        query: INVENTORY_QUERY,
        variables: {
          filter: `sku:${JSON.stringify(sku.trim())}`,
          locationId: PICKING_LOCATION_ID,
        },
      },
      {
        headers: { 'X-Shopify-Access-Token': process.env.SHOPIFY_ADMIN_API_TOKEN },
        timeout: 8000,
      },
    )
    if (data.errors?.length) {
      console.warn('Shopify rejected pick list inventory lookup:', data.errors.map((error) => error.extensions?.code || error.message))
      return null
    }

    const item = data.data?.inventoryItems?.nodes?.[0]
    if (item?.sku?.trim().toUpperCase() !== sku.trim().toUpperCase()) return null

    const onHand = item.inventoryLevel?.quantities?.find(({ name }) => name === 'on_hand')?.quantity
    return Number.isInteger(onHand) ? onHand : null
  } catch (error) {
    console.warn('Pick list inventory lookup failed:', error.response?.status ?? error.code ?? 'unknown error')
    return null
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).send('Method not allowed')
  }

  const { skus } = req.body || {}
  if (!Array.isArray(skus) || skus.length === 0 || skus.some((sku) => typeof sku !== 'string' || !sku.trim())) {
    return res.status(400).send('Invalid or missing "skus" array')
  }

  const inventory = await Promise.all(skus.map(async (sku) => ({
    sku,
    onHand: await fetchOnHandQuantity(sku),
  })))
  return res.status(200).json(inventory)
}
