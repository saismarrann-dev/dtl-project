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
  await expect(page.getByText('View original archive evidence',{exact:false}).first()).toBeVisible();
  await page.getByRole('link',{name:'Open archived project'}).first().click();
  await page.getByRole('link',{name:'Explore extensions'}).click();
  await expect(page.getByText('Documented limitation',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Generated roadmap'})).toBeVisible();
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
  await page.getByRole('button',{name:'Research',exact:true,expanded:false}).click();
  await page.getByRole('link',{name:'Research Observatory'}).click();
  await page.getByLabel('Department',{exact:true}).selectOption('ECE');
  await expect(page.getByRole('heading',{name:'Department research distribution'})).toBeVisible();
  await page.getByRole('link',{name:'Empathy Research Lab'}).click();
  await expect(page.getByText('149',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Methodology'}).click();
  await page.getByRole('button',{name:'Explore next cause'}).click();
  await expect(page.getByText('They may not know what already exists.')).toBeVisible();
});


test('curriculum filters and 3D views',async({page})=>{
  await page.getByLabel('Subject',{exact:true}).selectOption('DSA');
  await page.getByLabel('Semester',{exact:true}).selectOption('3');
  await expect(page.locator('tbody tr').first()).toContainText('DSA');
  await expect(page.locator('tbody tr').first().locator('td').nth(3)).toHaveText('3');
  await page.getByRole('link',{name:'Knowledge Universe'}).click();
  await page.getByRole('button',{name:'Curriculum map'}).click();
  await expect(page.getByText('SEMESTER × SUBJECT × YEAR',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Research',exact:true,expanded:false}).click();
  await page.getByRole('link',{name:'Research Observatory'}).click();
  await expect(page.getByRole('slider',{name:'Rotate view'})).toBeVisible();
});
