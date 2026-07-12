/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.apache.fineract.infrastructure.core.data.EnumOptionData;
import org.apache.fineract.infrastructure.core.service.Page;
import org.apache.fineract.infrastructure.core.service.SearchParameters;
import org.apache.fineract.portfolio.creditscorecard.annotation.ScorecardService;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScorecardData;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScorecardFeatureData;
import org.apache.fineract.portfolio.creditscorecard.data.MLScorecardData;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecard;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardFeature;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardFeatureRepository;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardRepository;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureCategory;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureDataType;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureNotFoundException;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureValueType;
import org.apache.fineract.portfolio.creditscorecard.data.RuleBasedScorecardData;
import org.apache.fineract.portfolio.creditscorecard.data.StatScorecardData;
import org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature;
import org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeatureRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

@ScorecardService(name = "CreditScorecardReadPlatformService")
@RequiredArgsConstructor
public class CreditScorecardReadPlatformServiceImpl implements CreditScorecardReadPlatformService {

    private final CreditScorecardFeatureRepository featureRepository;
    private final CreditScorecardRepository scorecardRepository;
    private final LoanProductScorecardFeatureRepository loanProductScorecardFeatureRepository;

    @Override
    public CreditScorecardFeatureData retrieveNewScorecardFeatureDetails() {
        final Collection<EnumOptionData> valueTypeOptions = buildValueTypeOptions();
        final Collection<EnumOptionData> dataTypeOptions = buildDataTypeOptions();
        final Collection<EnumOptionData> categoryOptions = buildCategoryOptions();

        return CreditScorecardFeatureData.template(valueTypeOptions, dataTypeOptions, categoryOptions);
    }

    @Override
    public Collection<CreditScorecardFeatureData> retrieveLoanProductFeatures(Long productId) {
        if (productId == null) {
            return new ArrayList<>();
        }

        try {
            // Fetch loan product scorecard features from repository
            final List<LoanProductScorecardFeature> loanProductFeatures = loanProductScorecardFeatureRepository
                    .findByLoanProductId(productId);

            // Convert to CreditScorecardFeatureData
            return loanProductFeatures.stream()
                    .map(LoanProductScorecardFeature::toData)
                    .collect(Collectors.toList());
        } catch (Exception e) {
            // If repository is not available or error occurs, return empty list
            return new ArrayList<>();
        }
    }

    @Override
    public CreditScorecardData retrieveCreditScorecard(Long scorecardId) {
        return scorecardRepository.findById(scorecardId).map(this::mapToData)
                .orElseThrow(() -> new FeatureNotFoundException(scorecardId));
    }

    @Override
    public CreditScorecardData retrieveScorecardByLoanId(Long loanId) {
        if (loanId == null) {
            return null;
        }
        // Get the latest scorecard if multiple exist
        return scorecardRepository.findLatestByLoanId(loanId).map(this::mapToData).orElse(null);
    }

    @Override
    public CreditScorecardData loanScorecardTemplate() {
        return CreditScorecardData.loanTemplate();
    }

    @Override
    public CreditScorecardData loanScorecardTemplate(CreditScorecardData scorecard) {
        return CreditScorecardData.loanScorecardWithTemplate(scorecard);
    }

    @Override
    public CreditScorecardFeature findOneFeatureWithNotFoundDetection(Long id) {
        return featureRepository.findById(id)
                .orElseThrow(() -> new FeatureNotFoundException(id));
    }

    @Override
    public List<CreditScorecardFeature> findAllFeaturesWithNotFoundDetection() {
        return featureRepository.findAll();
    }

    @Override
    public Page<CreditScorecardFeatureData> findAllFeaturesWithNotFoundDetection(SearchParameters searchParameters) {
        int offset = searchParameters.hasOffset() ? searchParameters.getOffset() : 0;
        int limit = searchParameters.hasLimit() ? searchParameters.getLimit() : SearchParameters.DEFAULT_MAX_LIMIT;
        
        // Calculate which page contains the desired offset
        // Spring Data JPA uses page-based pagination, so we need to:
        // 1. Find the page that contains our offset
        // 2. Slice the results to get the correct records starting from offset
        int pageSize = limit;
        int pageNumber = offset / pageSize;
        int offsetWithinPage = offset % pageSize;
        
        // To handle non-aligned offsets, we need to fetch a page large enough to cover
        // both the offset and the limit. Calculate the required page size.
        int requiredPageSize = offsetWithinPage + limit;
        
        // Create Pageable with sort if specified
        Pageable pageable = createPageable(searchParameters, pageNumber, requiredPageSize);
        
        // Fetch the page that contains our desired offset
        org.springframework.data.domain.Page<CreditScorecardFeature> featurePage = featureRepository.findAll(pageable);
        
        List<CreditScorecardFeature> allFeatures = featurePage.getContent();
        
        // Slice the results: skip offsetWithinPage records and take up to limit
        List<CreditScorecardFeature> slicedFeatures = allFeatures.stream()
                .skip(offsetWithinPage)
                .limit(limit)
                .collect(Collectors.toList());
        
        List<CreditScorecardFeatureData> featureDataList = slicedFeatures.stream()
                .map(CreditScorecardFeature::toData)
                .collect(Collectors.toList());
        
        return new Page<>(featureDataList, (int) featurePage.getTotalElements());
    }

    private CreditScorecardData mapToData(CreditScorecard scorecard) {
        if (scorecard == null) {
            return null;
        }
        String method = scorecard.getScoringMethod();
        String model = scorecard.getScoringModel();
        if (scorecard.getRuleBasedScorecard() != null) {
            return CreditScorecardData.ruleBasedInstance(scorecard.getId(), method, model,
                    RuleBasedScorecardData.instance(scorecard.getRuleBasedScorecard()));
        } else if (scorecard.getMlScorecard() != null) {
            return CreditScorecardData.mlInstance(scorecard.getId(), method, model,
                    MLScorecardData.instance(scorecard.getMlScorecard()));
        } else if (scorecard.getStatScorecard() != null) {
            return CreditScorecardData.statInstance(scorecard.getId(), method, model,
                    StatScorecardData.instance(scorecard.getStatScorecard()));
        }
        return CreditScorecardData.instance(scorecard.getId(), method, model);
    }

    private Pageable createPageable(SearchParameters searchParameters, int pageNumber, int pageSize) {
        if (searchParameters.hasOrderBy()) {
            Sort.Direction direction = Sort.Direction.ASC;
            if (searchParameters.hasSortOrder()) {
                String sortOrder = searchParameters.getSortOrder().toUpperCase();
                if ("DESC".equals(sortOrder) || "DESCENDING".equals(sortOrder)) {
                    direction = Sort.Direction.DESC;
                }
            }
            return PageRequest.of(pageNumber, pageSize, Sort.by(direction, searchParameters.getOrderBy()));
        }
        
        return PageRequest.of(pageNumber, pageSize);
    }

    private Collection<EnumOptionData> buildValueTypeOptions() {
        final Collection<EnumOptionData> options = new ArrayList<>();
        for (FeatureValueType valueType : FeatureValueType.values()) {
            if (!valueType.equals(FeatureValueType.INVALID)) {
                options.add(CreditScorecardEnumerations.featureValueType(valueType));
            }
        }
        return options;
    }

    private Collection<EnumOptionData> buildDataTypeOptions() {
        final Collection<EnumOptionData> options = new ArrayList<>();
        for (FeatureDataType dataType : FeatureDataType.values()) {
            if (!dataType.equals(FeatureDataType.INVALID)) {
                options.add(CreditScorecardEnumerations.featureDataType(dataType));
            }
        }
        return options;
    }

    private Collection<EnumOptionData> buildCategoryOptions() {
        final Collection<EnumOptionData> options = new ArrayList<>();
        for (FeatureCategory category : FeatureCategory.values()) {
            if (!category.equals(FeatureCategory.INVALID)) {
                options.add(CreditScorecardEnumerations.featureCategory(category));
            }
        }
        return options;
    }
}
