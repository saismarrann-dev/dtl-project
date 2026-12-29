import { expect, test } from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.goto('/login/student');
  await page.getByLabel('Username').fill('demo-student');
  await page.getByLabel('Password').fill('Episteme-student-2026');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Project Archive',exact:true})).toBeVisible();
});

test('semantic search, functional filters, and source inspection',async({page})=>{
  await page.goto('/');
  await page.getByRole('textbox',{name:'Search for an idea, method, or research topic'}).fill('reduce food wastage in hostels');
  await page.getByRole('button',{name:'Search archive'}).click();
  await expect(page.getByRole('link',{name:/Surplus Meal Redistribution/}).first()).toBeVisible();
  await page.getByLabel('Branch',{exact:true}).selectOption('CD');
  await expect(page.locator('.result .tag-row').first()).toContainText('CD');
  await page.getByText('Why this matched',{exact:true}).first().click();
  await expect(page.locator('.result blockquote').first()).toBeVisible();
  await page.getByRole('link',{name:/Surplus Meal Redistribution/}).first().click();
  await expect(page.getByRole('heading',{name:'Source documents'})).toBeVisible();
});
test('proposal evidence and a persisted extension roadmap',async({page})=>{
  await page.goto('/similarity');
  await page.getByLabel('Proposal title').fill('Campus meal recovery');
  await page.getByLabel('Problem statement').fill('Reduce food wastage in hostels and share surplus meals.');
  await page.getByLabel('Methodology').fill('Forecast demand and dispatch meal donations.');
  await page.getByRole('button',{name:'Analyze conceptual overlap'}).click();
  await expect(page.getByRole('group',{name:'3D similarity map'})).toBeVisible();
  await page.getByRole('button',{name:'Focus selected'}).click();
  await expect(page.getByRole('group',{name:'3D similarity map'}).locator('.spatial-node')).toHaveCount(2);
  await page.getByRole('button',{name:'Show all matches'}).click();
  await expect(page.getByText('View original archive evidence',{exact:false}).first()).toBeVisible();
  await page.getByRole('link',{name:'Open archived project'}).first().click();
  await page.getByRole('link',{name:'Explore extensions'}).click();
  await expect(page.getByText('Documented limitation',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Generated roadmap'})).toBeVisible();
  await expect(page.getByRole('group',{name:'3D extension pathway'})).toBeVisible();
  await page.locator('.stage-tabs').getByRole('button',{name:'Improvement',exact:true}).click();
  await page.getByRole('button',{name:'Edit stage'}).click();
  await expect(page.locator('#roadmap-field-proposal')).toBeFocused();
  const download = page.waitForEvent('download');
  await page.getByRole('button',{name:'Download PDF'}).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  await page.getByRole('button',{name:'Save roadmap'}).click();
  await expect(page.getByRole('status')).toContainText('Roadmap saved.');
});
test('spatial and research navigation',async({page})=>{
  await page.goto('/universe');
  await expect(page.getByLabel('Interactive project graph',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'2D',exact:true}).click();
  await expect(page.getByRole('button',{name:'3D',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Zoom in'}).click();
  await page.getByRole('button',{name:'Semantic landscape'}).click();
  await expect(page.getByText('EMBEDDING PROJECTION',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await page.getByRole('link',{name:'Research Observatory'}).click();
  await page.getByLabel('Department',{exact:true}).selectOption('ECE');
  await expect(page.getByRole('heading',{name:'Department research distribution'})).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByLabel('Find a page').fill('Extension Studio');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Search source projects')).toBeVisible();
});


test('curriculum filters and 3D views',async({page})=>{
  await page.getByLabel('Subject',{exact:true}).selectOption('DSA');
  await page.getByLabel('Semester',{exact:true}).selectOption('3');
  await expect(page.locator('tbody tr').first()).toContainText('DSA');
  await expect(page.locator('tbody tr').first().locator('td').nth(3)).toHaveText('3');
  await page.getByLabel('Open navigation').click();
  await page.getByRole('dialog').getByRole('link',{name:'Knowledge Universe'}).click();
  await page.getByRole('button',{name:'Curriculum map'}).click();
  await expect(page.getByText('SEMESTER × SUBJECT × YEAR',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await page.getByRole('link',{name:'Research Observatory'}).click();
  await expect(page.getByRole('slider',{name:'Rotate view'})).toBeVisible();
});

test('posters navigate repeatedly and project comparisons show shared technology',async({page})=>{
  await page.setViewportSize({width:1440,height:960});
  await page.goto('/');
  await page.getByRole('link',{name:'Explore Knowledge Universe',exact:true}).click();
  await expect(page).toHaveURL(/universe$/);
  await page.getByRole('link',{name:'Explore Similarity Lab',exact:true}).click();
  await expect(page).toHaveURL(/similarity$/);
  await page.getByRole('link',{name:'Explore Extension Studio',exact:true}).click();
  await expect(page).toHaveURL(/extensions$/);
  await page.goto('/compare');
  await page.getByLabel('Find projects to compare').fill('waste classification mixed plastics');
  await page.getByRole('button',{name:/Intelligent Waste Classification — Mixed plastics/}).click();
  await expect(page.getByRole('group',{name:'3D project comparison'})).toBeVisible();
  await page.getByLabel('Find projects to compare').fill('waste classification glass');
  await page.getByRole('button',{name:/Intelligent Waste Classification — Glass containers/}).click();
  await expect(page.locator('.research-visual .spatial-node')).toHaveCount(3);
  await page.locator('.stage-tabs').getByRole('button',{name:'Shared tools',exact:true}).click();
  await expect(page.locator('.stage-inspector')).toContainText('Python');
  await page.getByRole('button',{name:'Rotate right',exact:true}).click();
});

test('unified archive preserves filters and comparison selections across views',async({page})=>{
  await page.getByRole('button',{name:'Browse records',exact:true}).click();
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await page.getByRole('textbox',{name:'Search for an idea, method, or research topic'}).fill('waste classification');
  await page.getByRole('button',{name:'Search archive'}).click();
  await expect(page.getByRole('button',{name:'Ranked search'})).toHaveAttribute('aria-pressed','true');
  await page.locator('.result').first().getByRole('checkbox').check();
  await page.locator('.result').nth(1).getByRole('checkbox').check();
  await page.getByRole('button',{name:'Browse records',exact:true}).click();
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await expect(page.getByRole('link',{name:'Compare 2/4'})).toBeVisible();
  await page.goto('/discover?q=water+treatment');
  await expect(page).toHaveURL(/archive\?q=water\+treatment$/);
  await expect(page.getByRole('button',{name:'Ranked search'})).toHaveAttribute('aria-pressed','true');
});
