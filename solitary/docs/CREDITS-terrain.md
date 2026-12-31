# Terrain and rocks: sources

All sources are public domain or CC0. No attribution is legally required; it is given here as thanks and for provenance.

## Real Mars data (public domain, NASA/JPL/University of Arizona/MSSS/USGS Astrogeology)
- HiRISE 1 m elevation model of the Jezero landing region: `JEZ_hirise_soc_006_DTM_MOLAtopography_DeltaGeoid_1m_*_blend40.tif`
- HiRISE 25 cm orthophoto mosaic: `JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first.tif`
- CTX 20 m elevation model: `M20_JezeroCrater_CTXDEM_20m.tif`
- CTX 5 m orthophoto mosaic: `M20_JezeroCrater_CTXortho_mosaic_5m.tif`
- Host for all four: asc-pds-services.s3.us-west-2.amazonaws.com (USGS Astrogeology, Mars 2020 terrain relative navigation products)
- Colour and stone density reference only, not shipped: NASA/JPL-Caltech/MSSS image PIA16051

The heights are smoothed lightly, levelled at the station and landing pads, and given extra ledges on the steep scarps. Surface colour comes from the orthophoto with its shading removed and a Mars palette applied.

## Scanned materials and rocks (CC0)
- Poly Haven textures: gravelly_sand, aerial_beach_01
- Poly Haven models: moon_rock_01 to moon_rock_06, rock_07, namaqualand_boulder_03 to namaqualand_boulder_06, namaqualand_cliff_01, namaqualand_cliff_02, namaqualand_stones_01
- ambientCG materials: Ground022, Rock005, Rock022

All were regraded to Martian colours, reduced to several levels of detail and rebaked by the scripts in `tools/terrain/`.
