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
import org.apache.fineract.infrastructure.core.data.EnumOptionData;
import org.apache.fineract.infrastructure.core.service.Page;
import org.apache.fineract.infrastructure.core.service.SearchParameters;
import org.apache.fineract.portfolio.charge.exception.ChargeIsNotActiveException;
import org.apache.fineract.portfolio.creditscorecard.annotation.ScorecardService;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScorecardData;
import org.apache.fineract.portfolio.creditscorecard.data.CreditScorecardFeatureData;
import org.apache.fineract.portfolio.creditscorecard.data.MLScorecardData;
import org.apache.fineract.portfolio.creditscorecard.data.RuleBasedScorecardData;
import org.apache.fineract.portfolio.creditscorecard.data.StatScorecardData;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecard;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardFeature;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardFeatureRepository;
import org.apache.fineract.portfolio.creditscorecard.domain.CreditScorecardRepository;
import org.apache.fineract.portfolio.creditscorecard.domain.FeatureNotFoundException;
import org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeature;
import org.apache.fineract.portfolio.loanproduct.productmix.domain.LoanProductScorecardFeatureRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

@ScorecardService(name = "CreditScorecardReadPlatformService")
public class CreditScorecardReadPlatformServiceImpl implements CreditScorecardReadPlatformService {

    private final CreditScorecardRepository scorecardRepository;
    private final CreditScorecardFeatureRepository featureRepository;
    private final CreditScorecardFeatureDropdownReadPlatformService creditScorecardFeatureDropdownReadPlatformService;
    private final LoanProductScorecardFeatureRepository loanProductScorecardFeatureRepository;

    @Autowired
    public CreditScorecardReadPlatformServiceImpl(final CreditScorecardRepository scorecardRepository,
            final CreditScorecardFeatureRepository featureRepository,
            final CreditScorecardFeatureDropdownReadPlatformService creditScorecardFeatureDropdownReadPlatformService,
            final LoanProductScorecardFeatureRepository loanProductScorecardFeatureRepository) {
        this.scorecardRepository = scorecardRepository;
        this.featureRepository = featureRepository;
        this.creditScorecardFeatureDropdownReadPlatformService = creditScorecardFeatureDropdownReadPlatformService;
        this.loanProductScorecardFeatureRepository = loanProductScorecardFeatureRepository;
    }

    @Override
    public CreditScorecardFeatureData retrieveNewScorecardFeatureDetails() {

        final Collection<EnumOptionData> valueTypeOptions = this.creditScorecardFeatureDropdownReadPlatformService.retrieveValueTypes();
        final Collection<EnumOptionData> dataTypeOptions = this.creditScorecardFeatureDropdownReadPlatformService.retrieveDataTypes();
        final Collection<EnumOptionData> categoryOptions = this.creditScorecardFeatureDropdownReadPlatformService.retrieveCategoryTypes();

        return CreditScorecardFeatureData.template(valueTypeOptions, dataTypeOptions, categoryOptions);
    }

    @Override
    public Collection<CreditScorecardFeatureData> retrieveLoanProductFeatures(Long productId) {
        if (productId == null) {
            return new ArrayList<>();
        }

        final List<LoanProductScorecardFeature> loanProductFeatures = this.loanProductScorecardFeatureRepository.findByLoanProductId(productId);
        return loanProductFeatures.stream().map(LoanProductScorecardFeature::toData).collect(Collectors.toList());
    }

    @Override
    public CreditScorecardData retrieveCreditScorecard(Long scorecardId) {
        return this.scorecardRepository.findById(scorecardId).map(this::mapToData).orElse(null);
    }

    @Override
    public CreditScorecardData retrieveScorecardByLoanId(Long loanId) {
        if (loanId == null) {
            return null;
        }
        return this.scorecardRepository.findByLoanId(loanId).map(this::mapToData).orElse(null);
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
    public CreditScorecardFeature findOneFeatureWithNotFoundDetection(final Long id) {

        final CreditScorecardFeature scorecardFeature = this.featureRepository.findById(id)
                .orElseThrow(() -> new FeatureNotFoundException(id));
        if (scorecardFeature.isDeleted()) {
            throw new FeatureNotFoundException(id);
        }
        if (!scorecardFeature.isActive()) {
            throw new ChargeIsNotActiveException(id, scorecardFeature.getName());
        }

        return scorecardFeature;
    }

    @Override
    public List<CreditScorecardFeature> findAllFeaturesWithNotFoundDetection() {
        return this.featureRepository.findAll().stream().filter(CreditScorecardFeature::isActive).filter(feature -> !feature.isDeleted())
                .collect(Collectors.toList());
    }

    @Override
    public Page<CreditScorecardFeatureData> findAllFeaturesWithNotFoundDetection(final SearchParameters searchParameters) {
        final Pageable pageable = createPageable(searchParameters);
        final org.springframework.data.domain.Page<CreditScorecardFeature> featurePage = this.featureRepository.findAll(pageable);

        final List<CreditScorecardFeatureData> featureData = featurePage.getContent().stream().map(CreditScorecardFeature::toData)
                .collect(Collectors.toList());
        return new Page<>(featureData, (int) featurePage.getTotalElements());
    }

    private Pageable createPageable(final SearchParameters searchParameters) {
        final int offset = searchParameters.hasOffset() ? searchParameters.getOffset() : 0;
        final int limit = searchParameters.hasLimit() ? searchParameters.getLimit() : SearchParameters.DEFAULT_MAX_LIMIT;
        final int pageNumber = offset / limit;

        if (searchParameters.hasOrderBy()) {
            Sort.Direction direction = Sort.Direction.ASC;
            if (searchParameters.hasSortOrder()) {
                final String sortOrder = searchParameters.getSortOrder().toUpperCase();
                if ("DESC".equals(sortOrder) || "DESCENDING".equals(sortOrder)) {
                    direction = Sort.Direction.DESC;
                }
            }
            return PageRequest.of(pageNumber, limit, Sort.by(direction, searchParameters.getOrderBy()));
        }
        return PageRequest.of(pageNumber, limit);
    }

    private CreditScorecardData mapToData(final CreditScorecard scorecard) {
        if (scorecard == null) {
            return null;
        }

        if (scorecard.getMlScorecard() != null) {
            final MLScorecardData mlScorecardData = MLScorecardData.instance(scorecard.getMlScorecard());
            return CreditScorecardData.mlInstance(scorecard.getId(), scorecard.getScoringMethod(), scorecard.getScoringModel(), mlScorecardData);
        } else if (scorecard.getStatScorecard() != null) {
            final StatScorecardData statScorecardData = StatScorecardData.instance(scorecard.getStatScorecard());
            return CreditScorecardData.statInstance(scorecard.getId(), scorecard.getScoringMethod(), scorecard.getScoringModel(), statScorecardData);
        } else if (scorecard.getRuleBasedScorecard() != null) {
            final RuleBasedScorecardData ruleBasedScorecardData = RuleBasedScorecardData.instance(scorecard.getRuleBasedScorecard());
            return CreditScorecardData.ruleBasedInstance(scorecard.getId(), scorecard.getScoringMethod(), scorecard.getScoringModel(),
                    ruleBasedScorecardData);
        }
        return CreditScorecardData.instance(scorecard.getId(), scorecard.getScoringMethod(), scorecard.getScoringModel());
    }

}
